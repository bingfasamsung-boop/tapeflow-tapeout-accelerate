// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// The actual pinned TapeKit Hub/Proxy, not an emulation of the Sent event.
import {DeWebHub} from "tapekit-send-local/src/DeWebHub.sol";
import {DeWebProxy} from "tapekit-send-local/src/DeWebProxy.sol";

/// @notice Synthetic circuit environment ONLY for isolated chain 31337 tests.
contract NegotiationTapeSendCircuit {
    address public immutable administrator;
    mapping(uint256=>address) public ownerOf;
    constructor() { require(block.chainid==31337); administrator=msg.sender; }
    function setOwner(uint256 id,address wallet) external { require(msg.sender==administrator); ownerOf[id]=wallet; }
}
contract NegotiationTapeSendEnvironment {
    address public immutable implementation;
    constructor(address circuit) { require(block.chainid==31337); implementation=circuit; }
    function isCPU(address circuit) external view returns(bool) { return circuit==implementation; }
    function paid(address) external pure returns(bool) { return true; }
    function account(address,bytes32,uint256 chain,address circuit,uint256 id) external pure returns(address) {
        return address(uint160(uint256(keccak256(abi.encode("LOCAL-TAPESEND-ONLY",chain,circuit,id)))));
    }
}
