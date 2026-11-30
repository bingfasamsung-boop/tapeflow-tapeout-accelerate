// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Isolated 31337 onboarding fixtures. NOT mainnet TapeOut inventory.
contract NegotiationSetupCircuit {
    address public immutable administrator;
    mapping(uint256 => address) private owners;
    mapping(uint256 => address) public getApproved;
    mapping(address => mapping(address => bool)) public isApprovedForAll;
    uint256 public supply;
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    constructor() { require(block.chainid == 31337); administrator = msg.sender; }
    function mint(address to) external returns (uint256 id) {
        require(msg.sender == administrator && to != address(0));
        id = ++supply; owners[id] = to; emit Transfer(address(0), to, id);
    }
    function ownerOf(uint256 id) public view returns (address) { require(owners[id] != address(0)); return owners[id]; }
    function approve(address to, uint256 id) external { require(msg.sender == ownerOf(id)); getApproved[id] = to; }
    function transferFrom(address from, address to, uint256 id) external {
        require(to != address(0) && ownerOf(id) == from);
        require(msg.sender == from || getApproved[id] == msg.sender || isApprovedForAll[from][msg.sender]);
        owners[id] = to; delete getApproved[id]; emit Transfer(from, to, id);
    }
    function tokensOf(address holder) external view returns (uint256[] memory ids) {
        uint256 count; for (uint256 id = 1; id <= supply; id++) if (owners[id] == holder) count++;
        ids = new uint256[](count); count = 0;
        for (uint256 id = 1; id <= supply; id++) if (owners[id] == holder) ids[count++] = id;
    }
}

contract NegotiationSetupEnvironment {
    address public immutable implementation;
    uint256 public constant FEE = 0.01 ether;
    mapping(address => bool) public paid;
    event Opened(address indexed circuits, uint256 indexed tokenId, address indexed account, address payer);
    constructor(address circuit) { require(block.chainid == 31337); implementation = circuit; }
    function isCPU(address circuit) external view returns (bool) { return circuit == implementation; }
    function account(address, bytes32, uint256 chain, address circuit, uint256 id) public pure returns (address) {
        return address(uint160(uint256(keccak256(abi.encode("LOCAL-TAPESEND-SETUP", chain, circuit, id)))));
    }
    function accountOf(address circuit, uint256 id) public view returns (address) { return account(address(0), bytes32(0), block.chainid, circuit, id); }
    function isOpened(address circuit, uint256 id) external view returns (bool) { return paid[accountOf(circuit, id)]; }
    function open(address circuit, uint256 id) external payable returns (address container) {
        require(circuit == implementation && NegotiationSetupCircuit(circuit).ownerOf(id) == msg.sender);
        container = accountOf(circuit, id); require(!paid[container] && msg.value == FEE);
        paid[container] = true; emit Opened(circuit, id, container, msg.sender);
    }
}

/// @notice Same price-guarded buy/listingView shape as the public circuit market;
///         synthetic NFTs and test funds only. Acquisition is an actual EVM transfer.
contract NegotiationSetupMarket {
    struct Listing { address seller; address circuits; uint256 tokenId; uint96 price; bool active; }
    uint256 public nextListingId = 1;
    mapping(uint256 => Listing) private listings;
    mapping(address => uint256) public owed;
    event Sold(uint256 indexed id, address indexed buyer, address indexed circuits, uint256 tokenId, uint256 paidToSeller, uint256 fee);
    constructor() { require(block.chainid == 31337); }
    function list(address circuits, uint256 tokenId, uint96 price) external returns (uint256 id) {
        require(price > 0 && NegotiationSetupCircuit(circuits).ownerOf(tokenId) == msg.sender);
        require(NegotiationSetupCircuit(circuits).getApproved(tokenId) == address(this));
        id = nextListingId++; listings[id] = Listing(msg.sender, circuits, tokenId, price, true);
    }
    function listingView(uint256 id) public view returns (address seller, address circuits, uint256 tokenId, uint96 price, uint16 feeBps, bool valid) {
        Listing memory l = listings[id]; seller = l.seller; circuits = l.circuits; tokenId = l.tokenId; price = l.price;
        valid = l.active && NegotiationSetupCircuit(l.circuits).ownerOf(l.tokenId) == l.seller && NegotiationSetupCircuit(l.circuits).getApproved(l.tokenId) == address(this);
        feeBps = 0;
    }
    function setPrice(uint256 id, uint96 price) external { require(listings[id].seller == msg.sender && listings[id].active && price > 0); listings[id].price = price; }
    function delist(uint256 id) external { require(listings[id].seller == msg.sender); listings[id].active = false; }
    function buy(uint256 id, uint96 expectedPrice) external payable {
        (address seller, address circuits, uint256 tokenId, uint96 price,, bool valid) = listingView(id);
        require(valid && price == expectedPrice && msg.value == price && msg.sender != seller);
        listings[id].active = false; owed[seller] += price;
        NegotiationSetupCircuit(circuits).transferFrom(seller, msg.sender, tokenId);
        emit Sold(id, msg.sender, circuits, tokenId, price, 0);
    }
}
