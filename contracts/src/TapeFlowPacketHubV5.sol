// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TapeFlowPacketHubV4} from "./TapeFlowPacketHubV4.sol";

/// @notice All claims require a one-use, recipient-bound voucher signed by
/// the server-side authorizer. No waiting period is imposed on honest users.
/// The issuer must apply its own abuse policy; vouchers do not prove that
/// different wallets belong to different people.
contract TapeFlowPacketHubV5 is TapeFlowPacketHubV4 {
    uint256 public constant CLAIM_POLICY_VERSION = 5;
    error VoucherRequired();

    constructor(address claimAuthorizer, address feeRecipient)
        TapeFlowPacketHubV4(claimAuthorizer, feeRecipient)
    {}

    function claimEqual(uint256) external pure override { revert VoucherRequired(); }
    function claimDirected(uint256) external pure override { revert VoucherRequired(); }
    function claimLucky(uint256) external pure override { revert VoucherRequired(); }
    function claimPassword(uint256, bytes32) external pure override { revert VoucherRequired(); }

    function claimDirectedTo(ClaimVoucher calldata voucher, bytes calldata signature) external nonReentrant {
        bytes32 identity = _consumeVoucher(voucher, signature);
        _claimDirected(voucher.packetId, voucher.recipient, identity, msg.sender);
    }
}
