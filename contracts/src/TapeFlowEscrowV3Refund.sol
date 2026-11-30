// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TapeFlowEscrowV3} from "./TapeFlowEscrowV3.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice Separate immutable deployment. Existing V3 escrows are not migrated.
/// Funding uses the unchanged V3 domain, bound to this distinct contract address.
contract TapeFlowEscrowV3Refund is TapeFlowEscrowV3 {
    using SafeERC20 for IERC20;
    struct RefundRequest { uint64 nonce; bool pending; }
    mapping(uint256 => RefundRequest) public refundRequests;
    event RefundRequested(uint256 indexed escrowId, uint64 indexed nonce, address indexed buyer);
    event RefundDecided(uint256 indexed escrowId, uint64 indexed nonce, address indexed seller, bool accepted);
    event RefundWithdrawn(uint256 indexed escrowId, uint64 indexed nonce, address indexed buyer);

    constructor(address arbiter, bytes32 endpoint, address feeRecipient)
        TapeFlowEscrowV3(arbiter, endpoint, feeRecipient) {}

    function supportsMutualRefund() external pure returns (bool) { return true; }

    /// Request alone never closes an escrow or pauses its original deadlines.
    function requestMutualRefund(uint256 escrowId) external nonReentrant {
        Escrow storage e = escrows[escrowId];
        if (msg.sender != e.payer || e.payer == address(0)) revert NotAuthorized();
        _requireRefundOpen(e);
        RefundRequest storage request = refundRequests[escrowId];
        if (request.pending) revert InvalidState();
        request.nonce++;
        request.pending = true;
        emit RefundRequested(escrowId, request.nonce, msg.sender);
    }

    function withdrawMutualRefund(uint256 escrowId, uint64 nonce) external nonReentrant {
        Escrow storage e = escrows[escrowId];
        if (msg.sender != e.payer || e.payer == address(0)) revert NotAuthorized();
        _requireRefundOpen(e);
        RefundRequest storage request = refundRequests[escrowId];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        request.pending = false;
        emit RefundWithdrawn(escrowId, nonce, msg.sender);
    }

    /// The seller's consent transaction atomically returns the entire escrow.
    /// A nonce prevents a stale acceptance of a withdrawn/replaced request.
    function respondMutualRefund(uint256 escrowId, uint64 nonce, bool accept) external nonReentrant {
        Escrow storage e = escrows[escrowId];
        if (msg.sender != e.payee || e.payee == address(0)) revert NotAuthorized();
        _requireRefundOpen(e);
        RefundRequest storage request = refundRequests[escrowId];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        request.pending = false;
        emit RefundDecided(escrowId, nonce, msg.sender, accept);
        if (!accept) return;
        e.status = EscrowStatus.Refunded;
        e.closedAt = uint64(block.timestamp);
        _returnAsset(e.token, e.payer, uint256(e.amount) + e.serviceFee + e.arbiterReward);
        emit EscrowStatusChanged(escrowId, EscrowStatus.Refunded, msg.sender, uint64(block.timestamp));
    }

    function _requireRefundOpen(Escrow storage e) private view {
        if (e.status != EscrowStatus.Funded && e.status != EscrowStatus.Delivered && e.status != EscrowStatus.Disputed) revert InvalidState();
    }

    function _returnAsset(address token, address buyer, uint256 amount) private {
        if (token == NATIVE) {
            (bool ok,) = payable(buyer).call{value: amount}("");
            if (!ok) revert TransferFailed();
        } else {
            uint256 beforeBuyer = IERC20(token).balanceOf(buyer);
            uint256 beforeVault = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransfer(buyer, amount);
            if (IERC20(token).balanceOf(buyer) - beforeBuyer != amount || beforeVault - IERC20(token).balanceOf(address(this)) != amount) revert UnsupportedTokenBehavior();
        }
    }
}
