// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
/// @notice Test fixtures, not deployable production assets or wallet recommendations.
contract NegotiationTaxToken is ERC20 {
    bool public taxed;
    constructor() ERC20("Tax fixture", "TAX") {_mint(msg.sender, 1000000);}
    function setTaxed(bool value) external {taxed=value;}
    function _update(address from,address to,uint256 value) internal override {
        if(taxed&&from!=address(0)&&to!=address(0)&&value>1){super._update(from,to,value-1);super._update(from,address(0),1);}else super._update(from,to,value);
    }
}
contract Negotiation1271Wallet {
    address public immutable owner;
    constructor(address owner_){owner=owner_;}
    function isValidSignature(bytes32 hash,bytes calldata signature) external view returns(bytes4){(address recovered,ECDSA.RecoverError error,)=ECDSA.tryRecover(hash,signature);return error==ECDSA.RecoverError.NoError&&recovered==owner?bytes4(0x1626ba7e):bytes4(0xffffffff);}
    receive() external payable {}
}
