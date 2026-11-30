// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
import {TapeFlowCrossChainIntentV1} from "./TapeFlowCrossChainIntentV1.sol";
/// @notice Payer-confirmed solver escrow, not a bridge/light-client verifier.
/// One destination transaction hash may settle only one intent in this contract.
contract TapeFlowCrossChainIntentV2 is TapeFlowCrossChainIntentV1 {
    mapping(uint64 => mapping(bytes32 => bool)) public usedDestinationProof;
    error DestinationProofAlreadyUsed();
    function createIntent(address sourceToken,uint128 sourceAmount,uint64 destinationChainId,address recipient,address destinationToken,uint128 minimumAmount,uint64 deadline)
        public payable override returns(uint256) {
        if(deadline > block.timestamp + 365 days) revert InvalidInput();
        return super.createIntent(sourceToken,sourceAmount,destinationChainId,recipient,destinationToken,minimumAmount,deadline);
    }
    function confirmSettlement(uint256 id,address solver,bytes32 proof) public override {
        uint64 chain = intents[id].destinationChainId;
        if(usedDestinationProof[chain][proof]) revert DestinationProofAlreadyUsed();
        usedDestinationProof[chain][proof]=true;
        super.confirmSettlement(id,solver,proof);
    }
}
