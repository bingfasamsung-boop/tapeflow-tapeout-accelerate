// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
/// @dev LOCAL TEST ASSET ONLY. Never include in a mainnet deployment plan.
contract LocalBEM is ERC20 {
    constructor() ERC20("Local test BEM", "BEM") { _mint(msg.sender, 1_000_000 * 10 ** 8); }
    function decimals() public pure override returns (uint8) { return 8; }
}
