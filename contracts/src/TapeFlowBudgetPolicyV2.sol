// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ITapeFlowPolicy} from "./TapeFlowXHubV1.sol";

/// @notice Per-payer, per-asset spending rules. Opt-in; never a custody contract.
/// Limits apply only to payments explicitly routed through HUB with this policy.
contract TapeFlowBudgetPolicyV2 is ITapeFlowPolicy {
    struct Budget { uint128 singleLimit; uint128 dailyLimit; uint128 spentToday; uint64 day; bool frozen; }
    address public immutable HUB;
    mapping(address => mapping(address => Budget)) public budgets;
    mapping(address => mapping(address => bool)) public usesAllowlist;
    mapping(address => mapping(address => mapping(address => bool))) public recipientAllowed;
    event BudgetSet(address indexed payer, address indexed token, uint128 singleLimit, uint128 dailyLimit, bool allowlist);
    event RecipientSet(address indexed payer, address indexed token, address indexed recipient, bool allowed);
    event Frozen(address indexed payer, address indexed token, bool frozen);
    error NotHub();
    error InvalidInput();
    error PaymentDenied();

    constructor(address hub) { if (hub == address(0)) revert InvalidInput(); HUB = hub; }
    function setBudget(address token, uint128 singleLimit, uint128 dailyLimit, bool allowlist) external {
        Budget storage b = budgets[msg.sender][token];
        _rollDay(b);
        // Editing a limit must not erase already spent funds in the current day.
        b.singleLimit = singleLimit; b.dailyLimit = dailyLimit;
        usesAllowlist[msg.sender][token] = allowlist;
        emit BudgetSet(msg.sender, token, singleLimit, dailyLimit, allowlist);
    }
    function setRecipient(address token, address recipient, bool allowed) external {
        if (recipient == address(0)) revert InvalidInput();
        recipientAllowed[msg.sender][token][recipient] = allowed;
        emit RecipientSet(msg.sender, token, recipient, allowed);
    }
    function setFrozen(address token, bool value) external {
        budgets[msg.sender][token].frozen = value; emit Frozen(msg.sender, token, value);
    }
    function validate(address payer, address token, address recipient, uint256 amount, bytes32, bytes calldata) external returns (bool) {
        if (msg.sender != HUB) revert NotHub();
        Budget storage b = budgets[payer][token]; _rollDay(b);
        uint256 total = uint256(b.spentToday) + amount;
        if (b.frozen || amount == 0 || total > type(uint128).max
            || (b.singleLimit != 0 && amount > b.singleLimit)
            || (b.dailyLimit != 0 && total > b.dailyLimit)
            || (usesAllowlist[payer][token] && !recipientAllowed[payer][token][recipient])) revert PaymentDenied();
        b.spentToday = uint128(total); return true;
    }
    function _rollDay(Budget storage b) private {
        uint64 day = uint64(block.timestamp / 1 days);
        if (day != b.day) { b.day = day; b.spentToday = 0; }
    }
}
