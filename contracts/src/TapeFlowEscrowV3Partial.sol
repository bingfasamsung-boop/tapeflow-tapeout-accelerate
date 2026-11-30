// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TapeFlowEscrowV3} from "./TapeFlowEscrowV3.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice Separate immutable deployment. Existing V3 escrows are not migrated.
/// Funding uses the unchanged V3 domain, bound to this distinct contract address.
contract TapeFlowEscrowV3Partial is TapeFlowEscrowV3 {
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
        if (request.pending || partialRefundRequests[escrowId].pending || settlementRequests[escrowId].pending) revert InvalidState();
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
    struct PartialRefundRequest { uint64 nonce; bool pending; address requester; uint8 source; uint128 amount; }
    mapping(uint256 => PartialRefundRequest) public partialRefundRequests;
    mapping(uint256 => uint128) public partialBuyerRefunded;
    
    event PartialRefundRequested(uint256 indexed escrowId, uint64 indexed nonce, address indexed actor, uint8 source, uint128 amount);
    event PartialRefundDecided(uint256 indexed escrowId, uint64 indexed nonce, address indexed actor, uint8 source, uint128 amount, bool accepted);
    event PartialRefundWithdrawn(uint256 indexed escrowId, uint64 indexed nonce, address indexed actor, uint8 source, uint128 amount);
    function supportsPartialRefund() external pure returns (bool) { return true; }

    /// Both parties consent to the exact source, amount and request nonce.
    /// Only principal is returned; existing fees, terms and deadlines are unchanged.
    function requestPartialRefund(uint256 id, uint8 source, uint128 amount) external nonReentrant {
        Escrow storage e = escrows[id];
        if (e.payer == address(0) || (msg.sender != e.payer && msg.sender != e.payee)) revert NotAuthorized();
        _requireRefundOpen(e);
        PartialRefundRequest storage request = partialRefundRequests[id];
        if (request.pending || refundRequests[id].pending || settlementRequests[id].pending) revert InvalidState();
        if (source != 0) revert InvalidAmount();
        uint128 remaining = e.amount;
        if (amount == 0 || amount >= remaining) revert InvalidAmount();
        request.nonce++; request.pending = true; request.requester = msg.sender; request.source = source; request.amount = amount;
        emit PartialRefundRequested(id, request.nonce, msg.sender, source, amount);
    }

    function withdrawPartialRefund(uint256 id, uint64 nonce) external nonReentrant {
        Escrow storage e = escrows[id]; _requireRefundOpen(e);
        PartialRefundRequest storage request = partialRefundRequests[id];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        if (msg.sender != request.requester) revert NotAuthorized();
        request.pending = false;
        emit PartialRefundWithdrawn(id, nonce, msg.sender, request.source, request.amount);
    }

    function respondPartialRefund(uint256 id, uint64 nonce, bool accept) external nonReentrant {
        Escrow storage e = escrows[id]; _requireRefundOpen(e);
        PartialRefundRequest storage request = partialRefundRequests[id];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        if ((msg.sender != e.payer && msg.sender != e.payee) || msg.sender == request.requester) revert NotAuthorized();
        request.pending = false;
        emit PartialRefundDecided(id, nonce, msg.sender, request.source, request.amount, accept);
        if (!accept) return;
        uint128 amount = request.amount;
        if (amount >= e.amount) revert InvalidAmount();
        e.amount -= amount; partialBuyerRefunded[id] += amount;
        _returnAsset(e.token, e.payer, amount);
    }

    struct SettlementRequest { uint64 nonce; bool pending; address requester; uint8 kind; uint8 source; uint128 payment; bool finalized; }
    mapping(uint256 => SettlementRequest) public settlementRequests;
    event SettlementRequested(uint256 indexed escrowId, uint64 indexed nonce, address indexed actor, uint8 kind, uint8 source, uint128 payment);
    event SettlementWithdrawn(uint256 indexed escrowId, uint64 indexed nonce, address indexed actor, uint8 kind, uint8 source, uint128 payment);
    event SettlementDecided(uint256 indexed escrowId, uint64 indexed nonce, address indexed actor, uint8 kind, uint8 source, uint128 payment, bool accepted);
    function supportsMutualSettlement() external pure returns (bool) { return true; }

    /// kind 0 pays part of one party's remaining principal to the other and closes.
    /// kind 1 returns all remaining principals and unused fee/reward to their owners.
    /// No proposal can change a recipient, spend reserves, or approve itself.
    function requestSettlement(uint256 id, uint8 kind, uint8 source, uint128 payment) external nonReentrant {
        Escrow storage e = escrows[id];
        if (e.payer == address(0) || (msg.sender != e.payer && msg.sender != e.payee)) revert NotAuthorized();
        _requireRefundOpen(e);
        SettlementRequest storage request = settlementRequests[id];
        if (request.pending || refundRequests[id].pending || partialRefundRequests[id].pending) revert InvalidState();
        if (kind == 0) {
            if (source != 0) revert InvalidAmount();
            uint128 remaining = e.amount;
            if (payment == 0 || payment >= remaining) revert InvalidAmount();
        } else if (kind != 1 || source != 0 || payment != 0) revert InvalidAmount();
        request.nonce++; request.pending = true; request.requester = msg.sender;
        request.kind = kind; request.source = source; request.payment = payment; request.finalized = false;
        emit SettlementRequested(id, request.nonce, msg.sender, kind, source, payment);
    }

    function withdrawSettlement(uint256 id, uint64 nonce) external nonReentrant {
        Escrow storage e = escrows[id]; _requireRefundOpen(e);
        SettlementRequest storage request = settlementRequests[id];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        if (msg.sender != request.requester) revert NotAuthorized();
        request.pending = false;
        emit SettlementWithdrawn(id, nonce, msg.sender, request.kind, request.source, request.payment);
    }

    function respondSettlement(uint256 id, uint64 nonce, bool accept) external nonReentrant {
        Escrow storage e = escrows[id]; _requireRefundOpen(e);
        SettlementRequest storage request = settlementRequests[id];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        if ((msg.sender != e.payer && msg.sender != e.payee) || msg.sender == request.requester) revert NotAuthorized();
        request.pending = false;
        emit SettlementDecided(id, nonce, msg.sender, request.kind, request.source, request.payment, accept);
        if (!accept) return;
        request.finalized = true;
        e.status = request.kind == 1 ? EscrowStatus.Refunded : EscrowStatus.Released;
        e.closedAt = uint64(block.timestamp);
        uint256 buyerReturn = uint256(e.amount) + e.arbiterReward;
        if (request.kind == 1) buyerReturn += e.serviceFee;
        else {
            if (request.payment >= e.amount) revert InvalidAmount();
            buyerReturn -= request.payment;
            _returnAsset(e.token, e.payee, request.payment);
            _returnAsset(e.token, FEE_RECIPIENT, e.serviceFee);
        }
        _returnAsset(e.token, e.payer, buyerReturn);
        emit EscrowStatusChanged(id, e.status, msg.sender, uint64(block.timestamp));
    }

}
