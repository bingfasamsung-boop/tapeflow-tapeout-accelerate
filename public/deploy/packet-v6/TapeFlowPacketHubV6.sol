// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TapeFlowPacketHubV5} from "./TapeFlowPacketHubV5.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice Adds one-link, equally divided, allowlisted packets to V5.
/// @dev No upgrade/admin withdrawal. All old direct claim functions still revert.
/// Recipient lists are public onchain; these are not privacy-pool deposits.
contract TapeFlowPacketHubV6 is TapeFlowPacketHubV5 {
    using SafeERC20 for IERC20;
    uint256 public constant MULTI_DIRECTED_VERSION = 1;
    uint256 public constant MAX_DIRECTED_RECIPIENTS = 100;
    mapping(uint256 => mapping(address => bool)) private directedRecipients;
    error RecipientsNotSorted();
    error UnequalDivision();

    constructor(address claimAuthorizer, address feeRecipient)
        TapeFlowPacketHubV5(claimAuthorizer, feeRecipient) {}

    /// @dev Strictly increasing addresses reject zero and duplicates in O(n).
    /// The total must divide exactly in token atomic units: no last-user bonus.
    function createDirectedManyPacket(address token, address[] calldata recipients,
        uint128 total, uint64 deadline, bytes32 metadataHash)
        external payable nonReentrant returns (uint256 id)
    {
        uint256 count = recipients.length;
        if (count < 2 || count > MAX_DIRECTED_RECIPIENTS) revert InvalidCount();
        if (total == 0 || total % count != 0) revert UnequalDivision();
        uint256 share = total / count;
        if (share == 0 || share > type(uint96).max) revert InvalidAmount();
        if (deadline < block.timestamp + MIN_DEADLINE || deadline > block.timestamp + MAX_DEADLINE) revert InvalidDeadline();
        address previous;
        for (uint256 i; i < count; ++i) {
            if (uint160(recipients[i]) <= uint160(previous)) revert RecipientsNotSorted();
            previous = recipients[i];
        }
        uint256 fee = quoteServiceFee(total);
        uint256 payment = uint256(total) + fee;
        if (token == NATIVE) {
            if (msg.value != payment) revert InvalidAmount();
        } else {
            if (msg.value != 0) revert InvalidAmount();
            uint256 beforeBalance = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransferFrom(msg.sender, address(this), payment);
            if (IERC20(token).balanceOf(address(this)) - beforeBalance != payment) revert UnsupportedTokenBehavior();
        }
        _sendAsset(token, FEE_RECIPIENT, fee);
        id = nextPacketId++;
        packets[id] = Packet(msg.sender, token, address(0), total, uint96(share), deadline,
            uint64(block.number), uint32(count), 0, PacketKind.Directed,
            bytes32(0), bytes32(0), bytes32(0), metadataHash);
        for (uint256 i; i < count; ++i) directedRecipients[id][recipients[i]] = true;
        emit PacketCreated(id, msg.sender, token, PacketKind.Directed, total, fee, uint32(count), deadline, metadataHash);
    }

    function directedRecipientAllowed(uint256 packetId, address recipient) external view returns (bool) {
        Packet storage p = packets[packetId];
        return recipient != address(0) && p.creator != address(0) && p.kind == PacketKind.Directed
            && (p.directedTo == recipient || directedRecipients[packetId][recipient]);
    }

    function claimDirectedManyTo(ClaimVoucher calldata voucher, bytes calldata signature) external nonReentrant {
        Packet storage p = packets[voucher.packetId];
        if (p.creator == address(0)) revert InvalidAddress();
        if (p.kind != PacketKind.Directed || p.directedTo != address(0) || p.maxClaims < 2) revert WrongKind();
        if (block.timestamp > p.deadline) revert Expired();
        if (p.claimCount >= p.maxClaims || p.remaining == 0) revert FullyClaimed();
        bytes32 identity = _consumeVoucher(voucher, signature);
        if (!directedRecipients[voucher.packetId][voucher.recipient]) revert InvalidVoucher();
        if (claimedAddress[voucher.packetId][voucher.recipient] || claimedIdentity[voucher.packetId][identity]) revert AlreadyClaimed();
        claimedAddress[voucher.packetId][voucher.recipient] = true;
        claimedIdentity[voucher.packetId][identity] = true;
        uint256 value = p.amountPerClaim;
        if (value == 0 || value > p.remaining) revert InvalidAmount();
        p.remaining -= uint128(value);
        ++p.claimCount;
        _sendAsset(p.token, voucher.recipient, value);
        emit PacketClaimed(voucher.packetId, voucher.recipient, msg.sender, identity, value);
    }
}
