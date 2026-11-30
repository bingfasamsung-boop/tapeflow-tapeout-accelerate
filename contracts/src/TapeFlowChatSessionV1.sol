// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {TapeFlowOrderChatV1} from "./TapeFlowOrderChatV1.sol";

struct ChatWalletCall { address target; uint256 value; bytes data; }
struct ChatWalletBatch { ChatWalletCall[] calls; uint256 nonce; }

interface IChatWalletHook is IERC165 {
    function preCheck(ChatWalletCall[] calldata calls, address executor) external payable returns(bytes memory);
    function postCheck(bytes calldata context, address executor) external payable;
    function isValidSignatureCheck(address caller, bytes32 hash, bytes calldata signature) external view returns(bool);
}
interface IChatWallet {
    function IMPLEMENTATION() external view returns(address);
    function getOwnerSettings(bytes32 keyHash) external view returns(address validator, address hook, uint40 expiration, bool admin, bool expired);
}
interface IChatSendHub {
    function send(address circuits, uint256 tokenId, bytes32 to, bytes32 ref, bytes calldata payload) external returns(uint256);
}

/// @notice Chat-only external validator + execution hook for a pinned OKX wallet
/// extension interface. NOT an EOA delegation implementation and NOT a Gas bank.
/// Register as a non-admin, expiring key with BOTH validator and hook = this.
/// A separate, browser-held chat key pays Gas from a human-approved small budget;
/// this module permits no transfer of the primary wallet's assets.
/// Deployment, wallet compatibility and funded-flow verification are release gates.
contract TapeFlowChatSessionV1 is IChatWalletHook {
    struct Permission {
        bytes32 orderKey; address peer; address sessionKey;
        address circuits; uint256 tokenId; bytes32 endpoint;
        uint40 expiresAt; uint32 maxMessages;
        uint128 maxGasPrice; uint32 maxGasUnits; uint128 gasBudget;
    }
    struct Usage { uint32 messages; uint128 reservedGas; bool revoked; bool busy; }
    address public immutable walletImplementation;
    bytes32 public immutable walletCodeHash;
    address public immutable sendHub;
    address public immutable encryptedChat;
    bytes32 public immutable sendHubCodeHash;
    bytes32 public immutable encryptedChatCodeHash;
    mapping(address => mapping(bytes32 => Permission)) public permissions;
    mapping(address => mapping(bytes32 => Usage)) public usage;
    mapping(address => mapping(bytes32 => mapping(bytes32 => bool))) public usedMessage;
    bytes32 constant DOMAIN = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 constant CALL = keccak256("Call(address target,uint256 value,bytes data)");
    bytes32 constant BATCH = keccak256("BatchedCall(Call[] calls,uint256 nonce,uint48 validUntil,address walletImpl)Call(address target,uint256 value,bytes data)");
    error InvalidPermission(); error ForbiddenCall(); error BudgetExceeded(); error InvalidContext();
    event SessionConfigured(address indexed wallet, bytes32 indexed keyHash, bytes32 indexed orderKey);
    event SessionRevoked(address indexed wallet, bytes32 indexed keyHash);
    event ChatExecuted(address indexed wallet, bytes32 indexed orderKey, bytes32 indexed messageKey, uint32 messages);

    constructor(address implementation, bytes32 codeHash, address hub, address chat) {
        if(implementation.code.length==0 || implementation.codehash!=codeHash || hub.code.length==0 || chat.code.length==0) revert InvalidPermission();
        walletImplementation=implementation; walletCodeHash=codeHash;
        sendHub=hub; encryptedChat=chat;
        sendHubCodeHash=hub.codehash; encryptedChatCodeHash=chat.codehash;
    }
    function keyHash(address sessionKey) public pure returns(bytes32) { return keccak256(abi.encodePacked(sessionKey)); }
    function _wallet(address wallet) private view {
        if(walletImplementation.codehash!=walletCodeHash || IChatWallet(wallet).IMPLEMENTATION()!=walletImplementation) revert InvalidPermission();
    }
    /// @dev Called BY the primary wallet in an owner-approved setup batch. This
    /// cannot install a wallet owner: the wallet independently authorizes that.
    /// Replacing an existing session is forbidden; revoke and use a fresh key.
    function configure(Permission calldata p) external {
        _wallet(msg.sender);
        bytes32 key=keyHash(p.sessionKey);
        if(permissions[msg.sender][key].sessionKey!=address(0) || p.orderKey==bytes32(0) || p.peer==address(0) || p.peer==msg.sender
            || p.sessionKey==address(0) || p.sessionKey==msg.sender || p.expiresAt<=block.timestamp || p.expiresAt>block.timestamp+1 days
            || p.maxMessages==0 || p.maxMessages>100 || p.maxGasPrice==0 || p.maxGasUnits<100000 || p.maxGasUnits>2000000
            || p.gasBudget<uint256(p.maxGasPrice)*p.maxGasUnits
            || (p.circuits==address(0) ? p.tokenId!=0 || p.endpoint!=bytes32(0) : p.tokenId==0 || p.endpoint==bytes32(0))) revert InvalidPermission();
        permissions[msg.sender][key]=p;
        emit SessionConfigured(msg.sender,key,p.orderKey);
    }
    function revoke(bytes32 key) external {
        if(permissions[msg.sender][key].sessionKey==address(0) || usage[msg.sender][key].busy) revert InvalidPermission();
        usage[msg.sender][key].revoked=true;
        emit SessionRevoked(msg.sender,key);
    }
    function _active(address wallet, bytes32 key) private view returns(Permission storage p) {
        _wallet(wallet); p=permissions[wallet][key]; Usage storage u=usage[wallet][key];
        if(p.sessionKey==address(0) || p.expiresAt<=block.timestamp || u.revoked || u.busy) revert InvalidPermission();
        (address validator,address hook,uint40 expiration,bool admin,bool expired)=IChatWallet(wallet).getOwnerSettings(key);
        if(validator!=address(this) || hook!=address(this) || admin || expired || expiration!=p.expiresAt) revert InvalidPermission();
        if(u.messages>=p.maxMessages || uint256(u.reservedGas)+uint256(p.maxGasPrice)*p.maxGasUnits>p.gasBudget) revert BudgetExceeded();
    }
    function _allowed(address wallet, Permission storage p, ChatWalletCall[] memory calls) private view returns(bytes32 ref) {
        if(calls.length!=1 || calls[0].value!=0 || calls[0].data.length<4) revert ForbiddenCall();
        bytes memory data=calls[0].data; bytes4 selector;
        assembly ("memory-safe") { selector:=mload(add(data,32)) }
        // Copy the arguments only after bounding the total calldata size.
        if(data.length>20000) revert ForbiddenCall();
        bytes memory args=new bytes(data.length-4);
        // Copy words, not individual bytes: large ciphertext must not turn into
        // an unnecessarily expensive per-byte loop on the user's Gas budget.
        for(uint256 i; i<args.length; i+=32) {
            assembly ("memory-safe") { mstore(add(add(args,32),i),mload(add(add(data,36),i))) }
        }
        if(calls[0].target==sendHub && sendHub.codehash==sendHubCodeHash && selector==IChatSendHub.send.selector) {
            (address circuits,uint256 tokenId,bytes32 endpoint,bytes32 messageKey,bytes memory payload)=abi.decode(args,(address,uint256,bytes32,bytes32,bytes));
            if(p.circuits==address(0) || circuits!=p.circuits || tokenId!=p.tokenId || endpoint!=p.endpoint
                || payload.length<165 || payload.length>16000 || payload[0]!=0x54 || payload[1]!=0x53
                || payload[2]!=0x02 || payload[3]!=0x01 || uint8(payload[92])==0 || uint8(payload[92])>16
                || payload.length<93+56*uint256(uint8(payload[92]))+16) revert ForbiddenCall();
            ref=messageKey;
        } else if(calls[0].target==encryptedChat && encryptedChat.codehash==encryptedChatCodeHash && selector==TapeFlowOrderChatV1.post.selector) {
            (TapeFlowOrderChatV1.ChatPermission memory cp, bytes memory ownerSig, TapeFlowOrderChatV1.ChatMessage memory m, bytes memory sessionSig, bytes memory cipher)=
                abi.decode(args,(TapeFlowOrderChatV1.ChatPermission,bytes,TapeFlowOrderChatV1.ChatMessage,bytes,bytes));
            if(cp.orderKey!=p.orderKey || cp.logicalChainId!=block.chainid || cp.wallet!=wallet || cp.peer!=p.peer
                || cp.sessionKey!=p.sessionKey || cp.expiresAt>p.expiresAt || cp.maxMessages>p.maxMessages || m.mode!=1
                || ownerSig.length!=65 || sessionSig.length!=65 || cipher.length<42 || cipher.length>16384 || cipher[0]!=0x01
                || keccak256(cipher)!=m.payloadHash) revert ForbiddenCall();
            ref=m.messageKey;
        } else revert ForbiddenCall();
        if(ref==bytes32(0)) revert ForbiddenCall();
    }
    /// @dev Direct execution is deliberately restricted to the registered chat
    /// key as transaction sender, not a platform Gas payer. Mainnet backend must
    /// also verify the actual transaction sender and receipt before confirmation.
    function preCheck(ChatWalletCall[] calldata calls,address executor) external payable returns(bytes memory context) {
        if(msg.value!=0 || msg.sender==executor) revert ForbiddenCall();
        bytes32 key=keyHash(executor); Permission storage p=_active(msg.sender,key);
        if(tx.gasprice>p.maxGasPrice) revert BudgetExceeded();
        bytes32 ref=_allowed(msg.sender,p,calls);
        if(usedMessage[msg.sender][key][ref]) revert ForbiddenCall();
        Usage storage u=usage[msg.sender][key];
        u.busy=true; ++u.messages; u.reservedGas+=uint128(uint256(p.maxGasPrice)*p.maxGasUnits);
        usedMessage[msg.sender][key][ref]=true;
        context=abi.encode(key,ref,u.messages,msg.sender.balance);
    }
    function postCheck(bytes calldata context,address executor) external payable {
        (bytes32 key,bytes32 ref,uint32 count,uint256 balanceBefore)=abi.decode(context,(bytes32,bytes32,uint32,uint256));
        Usage storage u=usage[msg.sender][key];
        if(msg.value!=0 || key!=keyHash(executor) || !u.busy || u.messages!=count || !usedMessage[msg.sender][key][ref]
            || msg.sender.balance<balanceBefore) revert InvalidContext();
        u.busy=false;
        emit ChatExecuted(msg.sender,permissions[msg.sender][key].orderKey,ref,count);
    }
    /// @notice Only wallet executeWithRelayer EIP-712 hashes can authenticate.
    /// ERC-4337/UserOp, transfer authorizations, permit and arbitrary EIP-1271
    /// hashes cannot reuse a chat key. Direct execute is separately hook-guarded.
    function validateSignature(bytes32 key,bytes32 messageHash,bytes calldata validationData) external view returns(bool) {
        Permission storage p=_active(msg.sender,key);
        (ChatWalletBatch memory batch,uint48 until,bytes memory sig)=abi.decode(validationData,(ChatWalletBatch,uint48,bytes));
        if(until<=block.timestamp || until>p.expiresAt || batch.nonce>>96==196 || batch.nonce>>64==196) return false;
        _allowed(msg.sender,p,batch.calls);
        bytes32 callHash=keccak256(abi.encode(CALL,batch.calls[0].target,batch.calls[0].value,keccak256(batch.calls[0].data)));
        bytes32 structHash=keccak256(abi.encode(BATCH,keccak256(abi.encodePacked(callHash)),batch.nonce,until,walletImplementation));
        bytes32 domain=keccak256(abi.encode(DOMAIN,keccak256("SmartWallet"),keccak256("2.0.0"),block.chainid,msg.sender));
        bytes32 expected=keccak256(abi.encodePacked(hex"1901",domain,structHash));
        if(expected!=messageHash)return false;
        (address signer,ECDSA.RecoverError err,)=ECDSA.tryRecover(expected,sig);
        return err==ECDSA.RecoverError.NoError && signer==p.sessionKey;
    }
    function isValidSignatureCheck(address,bytes32,bytes calldata) external pure returns(bool) {return false;}
    function supportsInterface(bytes4 id) external pure returns(bool) {return id==type(IChatWalletHook).interfaceId || id==type(IERC165).interfaceId;}
}
