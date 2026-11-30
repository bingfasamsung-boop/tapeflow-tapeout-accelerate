// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice LOCAL TEST ONLY. Permissionless minting; never use this as a real asset.
contract NegotiationTestToken {
    string public name;
    string public symbol;
    uint8 public decimals;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    function initialize(string calldata n, string calldata s, uint8 d) external {
        require(bytes(name).length == 0, "initialized"); name=n; symbol=s; decimals=d;
    }
    function mint(address to, uint256 value) external {balanceOf[to]+=value;totalSupply+=value;emit Transfer(address(0),to,value);}
    function approve(address to, uint256 value) external returns(bool){allowance[msg.sender][to]=value;emit Approval(msg.sender,to,value);return true;}
    function transfer(address to, uint256 value) external returns(bool){_send(msg.sender,to,value);return true;}
    function transferFrom(address from,address to,uint256 value) external returns(bool){require(allowance[from][msg.sender]>=value,"allowance");allowance[from][msg.sender]-=value;_send(from,to,value);return true;}
    function _send(address from,address to,uint256 value) internal {require(to!=address(0)&&balanceOf[from]>=value,"balance");balanceOf[from]-=value;balanceOf[to]+=value;emit Transfer(from,to,value);}
}
