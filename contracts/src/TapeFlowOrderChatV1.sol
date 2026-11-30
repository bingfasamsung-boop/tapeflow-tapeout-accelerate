// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @notice Chat-only delegation. No asset custody, token approvals or arbitrary calls.
/// A party's signature authenticates its statements, not the other party's agreement.
contract TapeFlowOrderChatV1 is EIP712 {
    struct ChatPermission {
        bytes32 orderKey; uint64 logicalChainId; address wallet; address peer;
        address sessionKey; uint64 expiresAt; uint32 maxMessages; bytes32 salt;
    }
    struct ChatMessage { bytes32 messageKey; bytes32 savedHash; bytes32 payloadHash; uint32 nonce; uint8 mode; }
    bytes32 constant PERMISSION = keccak256("ChatPermission(bytes32 orderKey,uint64 logicalChainId,address wallet,address peer,address sessionKey,uint64 expiresAt,uint32 maxMessages,bytes32 salt)");
    bytes32 constant MESSAGE = keccak256("ChatMessage(bytes32 permissionId,bytes32 messageKey,bytes32 savedHash,bytes32 payloadHash,uint32 nonce,uint8 mode)");
    uint256 public constant MAX_CIPHERTEXT = 16384;
    mapping(bytes32 => bool) public revoked;
    mapping(bytes32 => mapping(uint32 => bool)) public usedNonce;
    mapping(bytes32 => mapping(bytes32 => bytes32)) public posted;
    mapping(bytes32 => address) public permissionOwner;
    event EncryptedChatPosted(bytes32 indexed orderKey, bytes32 indexed permissionId, bytes32 indexed messageKey,
        uint64 logicalChainId, address sender, address peer, uint32 nonce, bytes32 savedHash, bytes ciphertext);
    event ChatPermissionRevoked(bytes32 indexed permissionId, address indexed wallet);
    error InvalidPermission(); error InvalidMessage(); error AlreadyPosted();
    constructor() EIP712("TapeFlow Order Chat", "1") {}
    function permissionDigest(ChatPermission calldata p) public view returns(bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(PERMISSION,p.orderKey,p.logicalChainId,p.wallet,p.peer,p.sessionKey,p.expiresAt,p.maxMessages,p.salt)));
    }
    function revoke(ChatPermission calldata p) external {
        if(msg.sender!=p.wallet) revert InvalidPermission();
        bytes32 id=permissionDigest(p); revoked[id]=true; emit ChatPermissionRevoked(id,msg.sender);
    }
    function post(ChatPermission calldata p, bytes calldata ownerSignature, ChatMessage calldata m,
        bytes calldata sessionSignature, bytes calldata ciphertext) external {
        bytes32 id=permissionDigest(p);
        if(revoked[id] || p.wallet==address(0) || p.peer==address(0) || p.wallet==p.peer || p.sessionKey==address(0)
            || p.orderKey==bytes32(0) || p.logicalChainId==0 || p.maxMessages==0 || p.maxMessages>100
            || p.expiresAt<block.timestamp || ECDSA.recover(id,ownerSignature)!=p.wallet) revert InvalidPermission();
        if(m.mode!=1 || m.nonce>=p.maxMessages || m.messageKey==bytes32(0) || ciphertext.length<42
            || ciphertext.length>MAX_CIPHERTEXT || keccak256(ciphertext)!=m.payloadHash) revert InvalidMessage();
        if(usedNonce[id][m.nonce] || posted[id][m.messageKey]!=bytes32(0)) revert AlreadyPosted();
        bytes32 digest=_hashTypedDataV4(keccak256(abi.encode(MESSAGE,id,m.messageKey,m.savedHash,m.payloadHash,m.nonce,m.mode)));
        if(ECDSA.recover(digest,sessionSignature)!=p.sessionKey) revert InvalidMessage();
        usedNonce[id][m.nonce]=true; posted[id][m.messageKey]=m.payloadHash; permissionOwner[id]=p.wallet;
        emit EncryptedChatPosted(p.orderKey,id,m.messageKey,p.logicalChainId,p.wallet,p.peer,m.nonce,m.savedHash,ciphertext);
    }
}
