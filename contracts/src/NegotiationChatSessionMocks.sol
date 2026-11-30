// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
import {TapeFlowChatSessionV1,ChatWalletCall,IChatWalletHook} from "./TapeFlowChatSessionV1.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @notice Isolated fixtures only, not a substitute for an actual 7702 fork.
contract NegotiationChatWalletFixture {
    address public immutable owner;
    address public immutable IMPLEMENTATION;
    TapeFlowChatSessionV1 public guard;
    uint40 public expiration;
    bool public admin;
    bool public installed;
    constructor(address owner_,address implementation_){owner=owner_;IMPLEMENTATION=implementation_;}
    function install(address guard_,TapeFlowChatSessionV1.Permission calldata p,bool admin_) external {
        require(msg.sender==owner);
        guard=TapeFlowChatSessionV1(guard_);expiration=p.expiresAt;admin=admin_;installed=true;guard.configure(p);
    }
    function getOwnerSettings(bytes32) external view returns(address,address,uint40,bool,bool){return(installed?address(guard):address(0),address(guard),expiration,admin,block.timestamp>=expiration);}
    function revoke(bytes32 key) external {require(msg.sender==owner);guard.revoke(key);}
    function execute(ChatWalletCall[] calldata calls) external {
        bytes memory context=guard.preCheck(calls,msg.sender);
        for(uint256 i;i<calls.length;++i){(bool ok,)=calls[i].target.call{value:calls[i].value}(calls[i].data);require(ok,"call failed");}
        guard.postCheck(context,msg.sender);
    }
    function validate(bytes32 key,bytes32 hash,bytes calldata data) external view returns(bool){return guard.validateSignature(key,hash,data);}
    function alter(bool installed_,bool admin_) external {require(msg.sender==owner);installed=installed_;admin=admin_;}
    function isValidSignature(bytes32 hash,bytes calldata sig) external view returns(bytes4){(address signer,ECDSA.RecoverError err,)=ECDSA.tryRecover(hash,sig);return err==ECDSA.RecoverError.NoError&&signer==owner?bytes4(0x1626ba7e):bytes4(0xffffffff);}
    receive() external payable {}
}
contract NegotiationChatHubFixture {
    uint256 public messages;
    bool public fail;
    function setFail(bool value) external {fail=value;}
    function send(address,uint256,bytes32,bytes32,bytes calldata) external returns(uint256){require(!fail,"hub failed");return ++messages;}
}
