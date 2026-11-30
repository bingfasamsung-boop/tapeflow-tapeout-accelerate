// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title TapeFlow Double Deposit Escrow V4
/// @notice Independent deployment; existing single-deposit contracts are unchanged.
/// @notice Immutable EVM escrow with a default TapeFlow arbiter, review windows,
/// encrypted wallet-inbox messages, optional TapeSend anchors and a dispute-only
/// arbiter work queue.
/// @dev Encrypted payloads are public ciphertext. Plaintext and private keys never
/// belong on this contract. Every participant derives their inbox key from a wallet
/// signature and receives the per-order key through an X25519 envelope.
contract TapeFlowDoubleEscrowV4 is ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;

    address public constant NATIVE = address(0);
    uint64 public constant MIN_DEADLINE = 2 minutes;
    uint64 public constant MAX_DEADLINE = 365 days;
    uint64 public constant MIN_REVIEW_PERIOD = 30 minutes;
    uint64 public constant MAX_REVIEW_PERIOD = 30 days;
    uint64 public constant TAPEFLOW_INTERVENTION_DELAY = 15 days;
    uint256 public constant MAX_ENCRYPTED_MESSAGE_BYTES = 4_096;
    uint256 public constant MAX_CASE_KEY_ENVELOPE_BYTES = 192;
    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant SERVICE_FEE_BPS = 100; // 1%

    enum EscrowStatus { None, Funded, Delivered, Released, Refunded, Disputed, Resolved, AwaitingDeposits }
    enum MessageKind { Chat, Evidence, DeliveryProof, DisputeStatement, Resolution }

    struct Escrow {
        address payer;
        address payee;
        address arbiter;
        address token;
        uint128 amount;
        uint128 serviceFee;
        uint128 arbiterReward;
        uint64 deliveryDeadline;
        uint64 reviewPeriod;
        uint64 createdAt;
        uint64 deliveredAt;
        uint64 disputedAt;
        uint64 closedAt;
        EscrowStatus status;
        bytes32 metadataHash;
        bytes32 payerEndpoint;
        bytes32 payeeEndpoint;
        bytes32 arbiterEndpoint;
        bytes32 caseId;
    }

    struct MessageAnchor {
        address sender;
        MessageKind kind;
        bytes32 tapeSendRef;
        bytes32 contentHash;
        uint64 timestamp;
    }

    struct EncryptedMessage {
        address sender;
        MessageKind kind;
        bytes32 tapeSendRef;
        bytes32 ciphertextHash;
        uint64 timestamp;
        bytes ciphertext;
    }

    address public immutable defaultArbiter;
    bytes32 public immutable defaultArbiterEndpoint;
    address public immutable FEE_RECIPIENT;
    uint256 public nextEscrowId = 1;

    mapping(uint256 => Escrow) public escrows;
    mapping(address => uint256[]) private _payerEscrows;
    mapping(address => uint256[]) private _payeeEscrows;
    mapping(address => uint256[]) private _arbiterDisputes;
    uint256[] private _allDisputes;
    mapping(uint256 => MessageAnchor[]) private _messageAnchors;
    mapping(address => bytes32) public inboxPublicKey;
    mapping(uint256 => mapping(address => bytes)) private _caseKeyEnvelopes;
    mapping(uint256 => EncryptedMessage[]) private _encryptedMessages;
    mapping(uint256 => mapping(address => bool)) public fallbackApproval;
    mapping(uint256 => bool) public tapeFlowIntervened;

    event EscrowCreated(
        uint256 indexed escrowId,
        address indexed payer,
        address indexed payee,
        address token,
        uint256 amount,
        uint256 serviceFee,
        uint256 arbiterReward,
        uint64 deliveryDeadline,
        uint64 reviewPeriod,
        address arbiter,
        bytes32 payerEndpoint,
        bytes32 payeeEndpoint,
        bytes32 arbiterEndpoint,
        bytes32 caseId,
        bytes32 metadataHash
    );
    event InboxKeyRegistered(address indexed wallet, bytes32 publicKey);
    event CaseKeyGranted(uint256 indexed escrowId, address indexed grantee, address indexed grantedBy, bytes envelope);
    event EncryptedMessagePosted(
        uint256 indexed escrowId,
        address indexed sender,
        MessageKind kind,
        bytes32 indexed tapeSendRef,
        bytes32 ciphertextHash,
        uint64 timestamp
    );
    event EscrowStatusChanged(uint256 indexed escrowId, EscrowStatus status, address indexed actor, uint64 timestamp);
    event EscrowMessageAnchored(
        uint256 indexed escrowId,
        address indexed sender,
        MessageKind kind,
        bytes32 indexed tapeSendRef,
        bytes32 contentHash,
        uint64 timestamp
    );
    event EscrowResolved(
        uint256 indexed escrowId,
        address indexed arbiter,
        uint256 payerAmount,
        uint256 payeeAmount,
        bytes32 reasonHash
    );
    event TapeFlowArbiterRequested(uint256 indexed escrowId, address indexed party, bool payerApproved, bool payeeApproved);
    event ArbiterChanged(uint256 indexed escrowId, address indexed previousArbiter, address indexed newArbiter, bytes32 newEndpoint);
    event TapeFlowInterventionActivated(uint256 indexed escrowId, address indexed appointedArbiter, address indexed tapeFlowArbiter);

    error InvalidAddress();
    error InvalidAmount();
    error InvalidDeadline();
    error InvalidState();
    error InvalidReference();
    error NotAuthorized();
    error NotExpired();
    error TooEarly();
    error UnsupportedTokenBehavior();
    error TransferFailed();
    error PayloadTooLarge();

    constructor(address defaultArbiter_, bytes32 defaultArbiterEndpoint_, address feeRecipient_) EIP712("TapeFlow Escrow Agreement", "4") {
        if (defaultArbiter_ == address(0) || feeRecipient_ == address(0)) revert InvalidAddress();
        defaultArbiter = defaultArbiter_;
        defaultArbiterEndpoint = defaultArbiterEndpoint_;
        FEE_RECIPIENT = feeRecipient_;
    }

    struct Agreement {
        bytes32 orderKey;
        uint32 version;
        bytes32 rulesHash;
        address buyer;
        address seller;
        address token;
        uint128 amount;
        uint128 sellerDeposit;
        uint8 completionMode;
        uint128 arbiterReward;
        uint64 deliverySeconds;
        uint64 reviewSeconds;
        address arbiter;
        uint64 paymentDeadline;
        bytes32 payloadHash;
    }
    bytes32 public constant AGREEMENT_TYPEHASH = keccak256("Agreement(bytes32 orderKey,uint32 version,bytes32 rulesHash,address buyer,address seller,address token,uint128 amount,uint128 sellerDeposit,uint8 completionMode,uint128 arbiterReward,uint64 deliverySeconds,uint64 reviewSeconds,address arbiter,uint64 paymentDeadline,bytes32 payloadHash)");
    mapping(bytes32 => uint256) public agreementEscrowId;
    mapping(bytes32 => bool) public cancelledAgreement;
    mapping(uint256 => bytes32) public agreementDigest;
    mapping(uint256 => bytes) public encryptedRules;
    mapping(uint256 => uint128) public sellerDeposits;
    mapping(uint256 => uint8) public completionMode;
    mapping(uint256 => bool) public buyerFunded;
    mapping(uint256 => bool) public sellerFunded;
    mapping(uint256 => uint64) public fundingDeadline;
    mapping(uint256 => uint64) private _deliverySeconds;
    mapping(uint256 => mapping(address => bool)) public completionApproval;
    event CompletionApproved(uint256 indexed escrowId, address indexed party);
    event AgreementOpened(bytes32 indexed identity, uint256 indexed escrowId, bytes32 digest);
    event PartyDeposit(uint256 indexed escrowId, address indexed party, uint256 amount, bool bothFunded);
    event AgreementFunded(bytes32 indexed identity, uint256 indexed escrowId, bytes32 digest, uint32 version, bytes32 rulesHash);
    event AgreementCancelled(bytes32 indexed identity, address indexed actor);

    function agreementIdentity(Agreement calldata a) public pure returns (bytes32) {
        return keccak256(abi.encode(a.orderKey, a.buyer, a.seller));
    }

    function hashAgreement(Agreement calldata a) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(AGREEMENT_TYPEHASH,
            a.orderKey, a.version, a.rulesHash, a.buyer, a.seller, a.token,
            a.amount, a.sellerDeposit, a.completionMode, a.arbiterReward, a.deliverySeconds, a.reviewSeconds,
            a.arbiter, a.paymentDeadline, a.payloadHash)));
    }

    /// @notice Either bound party can revoke an unfunded agreement on chain.
    /// Revocation is permanent for this order identity, including older versions.
    function cancelAgreement(Agreement calldata a) external nonReentrant {
        if (msg.sender != a.buyer && msg.sender != a.seller) revert NotAuthorized();
        bytes32 identity = agreementIdentity(a);
        if (agreementEscrowId[identity] != 0) revert InvalidState();
        cancelledAgreement[identity] = true;
        emit AgreementCancelled(identity, msg.sender);
    }

    /// Both bound parties independently deposit against the same two signatures.
    /// Delivery time begins only after both deposits have been collected exactly.
    function fundAgreement(
        Agreement calldata a, bytes calldata buyerSignature, bytes calldata sellerSignature,
        bytes calldata buyerEnvelope, bytes calldata sellerEnvelope, bytes calldata rulesCipher
    ) external payable nonReentrant returns (uint256 id) {
        if ((msg.sender != a.buyer && msg.sender != a.seller) ||
            a.buyer == address(0) || a.seller == address(0) || a.buyer == a.seller) revert NotAuthorized();
        if (a.orderKey == bytes32(0) || a.rulesHash == bytes32(0) || a.version == 0) revert InvalidReference();
        if (a.amount == 0 || a.sellerDeposit == 0 || uint256(a.amount) + a.sellerDeposit > type(uint128).max ||
            a.completionMode > 3) revert InvalidAmount();
        if (a.deliverySeconds < MIN_DEADLINE || a.deliverySeconds > MAX_DEADLINE ||
            (a.reviewSeconds != 0 && a.reviewSeconds < MIN_REVIEW_PERIOD) || a.reviewSeconds > MAX_REVIEW_PERIOD) revert InvalidDeadline();
        if (block.timestamp > a.paymentDeadline) revert NotExpired();
        if (a.paymentDeadline > block.timestamp + 7 days) revert InvalidDeadline();
        if (a.arbiter == address(0) || a.arbiter == a.buyer || a.arbiter == a.seller) revert InvalidAddress();
        bytes32 identity = agreementIdentity(a);
        if (cancelledAgreement[identity]) revert InvalidState();
        _validateEnvelope(buyerEnvelope); _validateEnvelope(sellerEnvelope);
        if (rulesCipher.length == 0 || rulesCipher.length > 32768) revert PayloadTooLarge();
        if (keccak256(abi.encode(buyerEnvelope, sellerEnvelope, rulesCipher)) != a.payloadHash) revert InvalidReference();
        bytes32 digest = hashAgreement(a);
        if (!SignatureChecker.isValidSignatureNow(a.buyer, digest, buyerSignature) ||
            !SignatureChecker.isValidSignatureNow(a.seller, digest, sellerSignature)) revert NotAuthorized();
        id = agreementEscrowId[identity];
        if (id == 0) {
            id = nextEscrowId++;
            agreementEscrowId[identity] = id;
            agreementDigest[id] = digest;
            encryptedRules[id] = rulesCipher;
            sellerDeposits[id] = a.sellerDeposit;
            completionMode[id] = a.completionMode;
            fundingDeadline[id] = a.paymentDeadline;
            _deliverySeconds[id] = a.deliverySeconds;
            escrows[id] = Escrow({
                payer: a.buyer, payee: a.seller, arbiter: a.arbiter, token: a.token,
                amount: a.amount, serviceFee: uint128(quoteServiceFee(a.amount)), arbiterReward: a.arbiterReward,
                deliveryDeadline: 0, reviewPeriod: a.reviewSeconds,
                createdAt: uint64(block.timestamp), deliveredAt: 0, disputedAt: 0, closedAt: 0,
                status: EscrowStatus.AwaitingDeposits, metadataHash: a.rulesHash,
                payerEndpoint: bytes32(0), payeeEndpoint: bytes32(0),
                arbiterEndpoint: a.arbiter == defaultArbiter ? defaultArbiterEndpoint : bytes32(0), caseId: a.orderKey
            });
            _caseKeyEnvelopes[id][a.buyer] = buyerEnvelope;
            _caseKeyEnvelopes[id][a.seller] = sellerEnvelope;
            _payerEscrows[a.buyer].push(id); _payeeEscrows[a.seller].push(id);
            emit AgreementOpened(identity, id, digest);
            emit CaseKeyGranted(id, a.buyer, msg.sender, buyerEnvelope);
            emit CaseKeyGranted(id, a.seller, msg.sender, sellerEnvelope);
        } else if (agreementDigest[id] != digest || escrows[id].status != EscrowStatus.AwaitingDeposits) revert InvalidState();
        Escrow storage e = escrows[id];
        uint256 total;
        if (msg.sender == a.buyer) {
            if (buyerFunded[id]) revert InvalidState();
            buyerFunded[id] = true;
            total = uint256(e.amount) + e.serviceFee + e.arbiterReward;
        } else {
            if (sellerFunded[id]) revert InvalidState();
            sellerFunded[id] = true;
            total = sellerDeposits[id];
        }
        _collect(e.token, total);
        bool both = buyerFunded[id] && sellerFunded[id];
        if (both) {
            e.status = EscrowStatus.Funded;
            e.deliveryDeadline = uint64(block.timestamp) + _deliverySeconds[id];
            emit AgreementFunded(identity, id, digest, a.version, a.rulesHash);
        }
        emit PartyDeposit(id, msg.sender, total, both);
        emit EscrowStatusChanged(id, e.status, msg.sender, uint64(block.timestamp));
    }

    function supportsDoubleEscrow() external pure returns (bool) { return true; }

    /// Before activation either party may cancel; only actually deposited funds return.
    function cancelIncompleteFunding(uint256 id) external nonReentrant {
        Escrow storage e = _escrow(id);
        if (msg.sender != e.payer && msg.sender != e.payee) revert NotAuthorized();
        if (e.status != EscrowStatus.AwaitingDeposits) revert InvalidState();
        _closeRefund(id, e);
    }

    function refundIncompleteFunding(uint256 id) external nonReentrant {
        Escrow storage e = _escrow(id);
        if (e.status != EscrowStatus.AwaitingDeposits) revert InvalidState();
        if (block.timestamp <= fundingDeadline[id]) revert NotExpired();
        _closeRefund(id, e);
    }

    /// @notice Registers the caller's deterministic X25519 inbox public key.
    /// The corresponding secret is derived locally from a wallet signature and
    /// must never be submitted to this contract.
    function registerInboxKey(bytes32 publicKey) external {
        if (publicKey == bytes32(0)) revert InvalidReference();
        bytes32 current = inboxPublicKey[msg.sender];
        if (current != bytes32(0) && current != publicKey) revert InvalidState();
        inboxPublicKey[msg.sender] = publicKey;
        emit InboxKeyRegistered(msg.sender, publicKey);
    }

    /// @notice Adds an encrypted copy of the per-order key for an authorized reader.
    /// A party grants the arbiter only after a dispute, so pre-dispute history stays
    /// inaccessible to the arbiter until the dispute transition.
    function grantCaseKey(uint256 escrowId, address grantee, bytes calldata envelope) external {
        Escrow storage e = _escrow(escrowId);
        if (e.status == EscrowStatus.Released || e.status == EscrowStatus.Refunded || e.status == EscrowStatus.Resolved) revert InvalidState();
        if (msg.sender != e.payer && msg.sender != e.payee) revert NotAuthorized();
        bool party = grantee == e.payer || grantee == e.payee;
        bool appointed = e.status == EscrowStatus.Disputed && grantee == e.arbiter;
        bool tapeFlowParallel = e.status == EscrowStatus.Disputed && tapeFlowIntervened[escrowId] && grantee == defaultArbiter;
        if (!party && !appointed && !tapeFlowParallel) revert NotAuthorized();
        if (inboxPublicKey[grantee] == bytes32(0)) revert InvalidReference();
        if (_caseKeyEnvelopes[escrowId][grantee].length != 0) revert InvalidState();
        _validateEnvelope(envelope);
        _caseKeyEnvelopes[escrowId][grantee] = envelope;
        emit CaseKeyGranted(escrowId, grantee, msg.sender, envelope);
    }

    /// @notice Stores authenticated ciphertext so wallet-only participants can
    /// communicate without owning a TapeOut container. tapeSendRef may be zero;
    /// when present it proves an optional native TapeSend copy was also sent.
    function postEncryptedMessage(
        uint256 escrowId,
        MessageKind kind,
        bytes calldata ciphertext,
        bytes32 tapeSendRef
    ) external {
        Escrow storage e = _escrow(escrowId);
        _authorizeMessageSender(escrowId, e);
        if (kind == MessageKind.Resolution) revert InvalidState();
        if (ciphertext.length == 0) revert InvalidReference();
        if (ciphertext.length > MAX_ENCRYPTED_MESSAGE_BYTES) revert PayloadTooLarge();
        if (e.status == EscrowStatus.Released || e.status == EscrowStatus.Refunded || e.status == EscrowStatus.Resolved) revert InvalidState();
        bytes32 digest = keccak256(ciphertext);
        _encryptedMessages[escrowId].push(EncryptedMessage({
            sender: msg.sender,
            kind: kind,
            tapeSendRef: tapeSendRef,
            ciphertextHash: digest,
            timestamp: uint64(block.timestamp),
            ciphertext: ciphertext
        }));
        emit EncryptedMessagePosted(escrowId, msg.sender, kind, tapeSendRef, digest, uint64(block.timestamp));
    }

    function markDelivered(uint256 escrowId, bytes32 tapeSendRef, bytes32 proofHash) external {
        Escrow storage e = _escrow(escrowId);
        if (msg.sender != e.payee) revert NotAuthorized();
        if (e.status != EscrowStatus.Funded) revert InvalidState();
        if (block.timestamp > e.deliveryDeadline) revert NotExpired();
        if (proofHash == bytes32(0)) revert InvalidReference();
        e.status = EscrowStatus.Delivered;
        e.deliveredAt = uint64(block.timestamp);
        if (completionMode[escrowId] != 0 && !completionApproval[escrowId][e.payee]) {
            completionApproval[escrowId][e.payee] = true;
            emit CompletionApproved(escrowId, e.payee);
        }
        if (tapeSendRef != bytes32(0) || proofHash != bytes32(0)) {
            _anchor(escrowId, e, MessageKind.DeliveryProof, tapeSendRef, proofHash);
        }
        emit EscrowStatusChanged(escrowId, e.status, msg.sender, uint64(block.timestamp));
    }

    function releaseEscrow(uint256 escrowId) external nonReentrant {
        Escrow storage e = _escrow(escrowId);
        if (completionMode[escrowId] == 2) revert InvalidState();
        if (completionMode[escrowId] == 0) {
            if (msg.sender != e.payer) revert NotAuthorized();
        } else if (msg.sender != e.payer && msg.sender != e.payee) revert NotAuthorized();
        if (e.status != EscrowStatus.Funded && e.status != EscrowStatus.Delivered) revert InvalidState();
        if (completionMode[escrowId] != 0) {
            bool approved = completionApproval[escrowId][msg.sender];
            if (!approved) {
                completionApproval[escrowId][msg.sender] = true;
                emit CompletionApproved(escrowId, msg.sender);
            }
            if (!completionApproval[escrowId][e.payer] || !completionApproval[escrowId][e.payee]) {
                if (approved) revert InvalidState();
                return;
            }
        }
        _closeRelease(escrowId, e);
    }

    function finalizeAfterReview(uint256 escrowId) external nonReentrant {
        Escrow storage e = _escrow(escrowId);
        if (completionMode[escrowId] == 2 || e.reviewPeriod == 0 || e.status != EscrowStatus.Delivered) revert InvalidState();
        if (block.timestamp < uint256(e.deliveredAt) + e.reviewPeriod) revert TooEarly();
        _closeRelease(escrowId, e);
    }

    function refundUndelivered(uint256 escrowId) external nonReentrant {
        Escrow storage e = _escrow(escrowId);
        // Custom disposition and default damages require consent or a dispute ruling.
        if (completionMode[escrowId] >= 2) revert InvalidState();
        if (e.status != EscrowStatus.Funded) revert InvalidState();
        if (block.timestamp <= e.deliveryDeadline) revert NotExpired();
        _closeRefund(escrowId, e);
    }

    function openDispute(uint256 escrowId, bytes32 tapeSendRef, bytes32 evidenceHash) external {
        Escrow storage e = _escrow(escrowId);
        if (msg.sender != e.payer && msg.sender != e.payee) revert NotAuthorized();
        if (e.status != EscrowStatus.Funded && e.status != EscrowStatus.Delivered) revert InvalidState();
        e.status = EscrowStatus.Disputed;
        e.disputedAt = uint64(block.timestamp);
        _arbiterDisputes[e.arbiter].push(escrowId);
        _allDisputes.push(escrowId);
        if (tapeSendRef != bytes32(0) || evidenceHash != bytes32(0)) {
            _anchor(escrowId, e, MessageKind.DisputeStatement, tapeSendRef, evidenceHash);
        }
        emit EscrowStatusChanged(escrowId, e.status, msg.sender, uint64(block.timestamp));
    }

    function anchorMessage(
        uint256 escrowId,
        MessageKind kind,
        bytes32 tapeSendRef,
        bytes32 contentHash
    ) external {
        Escrow storage e = _escrow(escrowId);
        _authorizeMessageSender(escrowId, e);
        if (kind == MessageKind.Resolution) revert InvalidState();
        _anchor(escrowId, e, kind, tapeSendRef, contentHash);
    }

    /// @notice If the appointed arbiter cannot serve, both payer and payee must
    /// independently approve switching the live dispute to TapeFlow arbitration.
    function approveTapeFlowFallback(uint256 escrowId) external {
        Escrow storage e = _escrow(escrowId);
        if (e.status != EscrowStatus.Disputed) revert InvalidState();
        if (e.arbiter == defaultArbiter) revert InvalidState();
        if (msg.sender != e.payer && msg.sender != e.payee) revert NotAuthorized();
        fallbackApproval[escrowId][msg.sender] = true;
        bool payerApproved = fallbackApproval[escrowId][e.payer];
        bool payeeApproved = fallbackApproval[escrowId][e.payee];
        emit TapeFlowArbiterRequested(escrowId, msg.sender, payerApproved, payeeApproved);
        if (payerApproved && payeeApproved) {
            _switchToTapeFlow(escrowId, e);
        }
    }

    /// @notice TapeFlow may join a dispute that the appointed arbiter has left
    /// unresolved for at least fifteen days. The appointed arbiter keeps its
    /// authority; whichever authorized arbiter resolves first closes the case.
    function activateTapeFlowIntervention(uint256 escrowId) external {
        Escrow storage e = _escrow(escrowId);
        if (msg.sender != defaultArbiter) revert NotAuthorized();
        if (e.status != EscrowStatus.Disputed || e.arbiter == defaultArbiter || tapeFlowIntervened[escrowId]) revert InvalidState();
        if (block.timestamp < uint256(e.disputedAt) + TAPEFLOW_INTERVENTION_DELAY) revert TooEarly();
        tapeFlowIntervened[escrowId] = true;
        _arbiterDisputes[defaultArbiter].push(escrowId);
        emit TapeFlowInterventionActivated(escrowId, e.arbiter, defaultArbiter);
    }

    function resolveEscrow(
        uint256 escrowId,
        uint128 payerAmount,
        uint128 payeeAmount,
        bytes32 reasonHash
    ) external nonReentrant {
        Escrow storage e = _escrow(escrowId);
        if (e.status != EscrowStatus.Disputed) revert InvalidState();
        bool appointed = msg.sender == e.arbiter;
        bool tapeFlowParallel = tapeFlowIntervened[escrowId] && msg.sender == defaultArbiter;
        if (!appointed && !tapeFlowParallel) revert NotAuthorized();
        if (uint256(payerAmount) + payeeAmount != uint256(e.amount) + sellerDeposits[escrowId]) revert InvalidAmount();
        if (reasonHash == bytes32(0)) revert InvalidReference();

        e.status = EscrowStatus.Resolved;
        e.closedAt = uint64(block.timestamp);
        if (payerAmount != 0) _sendAsset(e.token, e.payer, payerAmount);
        if (payeeAmount != 0) _sendAsset(e.token, e.payee, payeeAmount);
        _sendAsset(e.token, FEE_RECIPIENT, e.serviceFee);
        if (e.arbiterReward != 0) _sendAsset(e.token, msg.sender, e.arbiterReward);
        emit EscrowResolved(escrowId, msg.sender, payerAmount, payeeAmount, reasonHash);
        emit EscrowStatusChanged(escrowId, e.status, msg.sender, uint64(block.timestamp));
    }

    function payerEscrowCount(address payer) external view returns (uint256) {
        return _payerEscrows[payer].length;
    }

    function payerEscrowAt(address payer, uint256 index) external view returns (uint256) {
        return _payerEscrows[payer][index];
    }

    function payeeEscrowCount(address payee) external view returns (uint256) {
        return _payeeEscrows[payee].length;
    }

    function payeeEscrowAt(address payee, uint256 index) external view returns (uint256) {
        return _payeeEscrows[payee][index];
    }

    /// @notice The arbiter work queue is populated only when an escrow is disputed.
    function arbiterDisputeCount(address arbiter) external view returns (uint256) {
        return _arbiterDisputes[arbiter].length;
    }

    function arbiterDisputeAt(address arbiter, uint256 index) external view returns (uint256) {
        return _arbiterDisputes[arbiter][index];
    }

    function disputeCount() external view returns (uint256) {
        return _allDisputes.length;
    }

    function disputeAt(uint256 index) external view returns (uint256) {
        return _allDisputes[index];
    }

    function messageCount(uint256 escrowId) external view returns (uint256) {
        return _messageAnchors[escrowId].length;
    }

    function messageAt(uint256 escrowId, uint256 index) external view returns (MessageAnchor memory) {
        return _messageAnchors[escrowId][index];
    }

    function caseKeyEnvelope(uint256 escrowId, address reader) external view returns (bytes memory) {
        Escrow storage e = _escrow(escrowId);
        if (!_isCaseReader(escrowId, e, msg.sender) || reader != msg.sender) revert NotAuthorized();
        return _caseKeyEnvelopes[escrowId][reader];
    }

    function hasCaseKeyEnvelope(uint256 escrowId, address reader) external view returns (bool) {
        _escrow(escrowId);
        return _caseKeyEnvelopes[escrowId][reader].length != 0;
    }

    function encryptedMessageCount(uint256 escrowId) external view returns (uint256) {
        Escrow storage e = _escrow(escrowId);
        if (!_isCaseReader(escrowId, e, msg.sender)) revert NotAuthorized();
        return _encryptedMessages[escrowId].length;
    }

    function encryptedMessageAt(uint256 escrowId, uint256 index) external view returns (EncryptedMessage memory) {
        Escrow storage e = _escrow(escrowId);
        if (!_isCaseReader(escrowId, e, msg.sender)) revert NotAuthorized();
        return _encryptedMessages[escrowId][index];
    }

    function reviewDeadline(uint256 escrowId) external view returns (uint256) {
        Escrow storage e = _escrow(escrowId);
        return e.deliveredAt == 0 || e.reviewPeriod == 0 ? 0 : uint256(e.deliveredAt) + e.reviewPeriod;
    }

    function _escrow(uint256 escrowId) private view returns (Escrow storage e) {
        e = escrows[escrowId];
        if (e.payer == address(0)) revert InvalidAddress();
    }

    function _anchor(
        uint256 escrowId,
        Escrow storage e,
        MessageKind kind,
        bytes32 tapeSendRef,
        bytes32 contentHash
    ) private {
        if (e.status == EscrowStatus.Released || e.status == EscrowStatus.Refunded || e.status == EscrowStatus.Resolved) revert InvalidState();
        if (contentHash == bytes32(0)) revert InvalidReference();
        _messageAnchors[escrowId].push(MessageAnchor(msg.sender, kind, tapeSendRef, contentHash, uint64(block.timestamp)));
        emit EscrowMessageAnchored(escrowId, msg.sender, kind, tapeSendRef, contentHash, uint64(block.timestamp));
    }

    function _authorizeMessageSender(uint256 escrowId, Escrow storage e) private view {
        if (msg.sender == e.payer || msg.sender == e.payee) return;
        bool appointed = msg.sender == e.arbiter;
        bool tapeFlowParallel = tapeFlowIntervened[escrowId] && msg.sender == defaultArbiter;
        if (e.status != EscrowStatus.Disputed || (!appointed && !tapeFlowParallel)) revert NotAuthorized();
    }

    function _isCaseReader(uint256 escrowId, Escrow storage e, address reader) private view returns (bool) {
        if (reader == e.payer || reader == e.payee) return true;
        if (e.status != EscrowStatus.Disputed) return false;
        if (reader == e.arbiter) return true;
        return tapeFlowIntervened[escrowId] && reader == defaultArbiter;
    }

    function _validateEnvelope(bytes calldata envelope) private pure {
        if (envelope.length == 0) revert InvalidReference();
        if (envelope.length > MAX_CASE_KEY_ENVELOPE_BYTES) revert PayloadTooLarge();
    }

    function _switchToTapeFlow(uint256 escrowId, Escrow storage e) private {
        address previous = e.arbiter;
        e.arbiter = defaultArbiter;
        e.arbiterEndpoint = defaultArbiterEndpoint;
        _arbiterDisputes[defaultArbiter].push(escrowId);
        emit ArbiterChanged(escrowId, previous, defaultArbiter, defaultArbiterEndpoint);
    }

    function quoteServiceFee(uint256 amount) public pure returns (uint256) {
        if (amount == 0) return 0;
        return (amount * SERVICE_FEE_BPS + BPS_DENOMINATOR - 1) / BPS_DENOMINATOR;
    }

    function _closeRelease(uint256 escrowId, Escrow storage e) private {
        e.status = EscrowStatus.Released;
        e.closedAt = uint64(block.timestamp);
        _sendAsset(e.token, completionMode[escrowId] == 0 ? e.payee : e.payer, e.amount);
        _sendAsset(e.token, e.payee, sellerDeposits[escrowId]);
        _sendAsset(e.token, FEE_RECIPIENT, e.serviceFee);
        if (e.arbiterReward != 0) _sendAsset(e.token, e.payer, e.arbiterReward);
        emit EscrowStatusChanged(escrowId, EscrowStatus.Released, msg.sender, uint64(block.timestamp));
    }

    function _closeRefund(uint256 escrowId, Escrow storage e) private {
        e.status = EscrowStatus.Refunded;
        e.closedAt = uint64(block.timestamp);
        if (buyerFunded[escrowId]) _sendAsset(e.token, e.payer, uint256(e.amount) + e.serviceFee + e.arbiterReward);
        if (sellerFunded[escrowId]) _sendAsset(e.token, e.payee, sellerDeposits[escrowId]);
        emit EscrowStatusChanged(escrowId, EscrowStatus.Refunded, msg.sender, uint64(block.timestamp));
    }

    function _collect(address token, uint256 amount) private {
        if (token == NATIVE) {
            if (msg.value != amount) revert InvalidAmount();
            return;
        }
        if (msg.value != 0) revert InvalidAmount();
        uint256 beforeBalance = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        if (IERC20(token).balanceOf(address(this)) - beforeBalance != amount) revert UnsupportedTokenBehavior();
    }

    function _sendAsset(address token, address recipient, uint256 amount) private {
        if (token == NATIVE) {
            (bool ok,) = payable(recipient).call{value: amount}("");
            if (!ok) revert TransferFailed();
        } else {
            uint256 beforeRecipient = IERC20(token).balanceOf(recipient);
            uint256 beforeVault = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransfer(recipient, amount);
            if (IERC20(token).balanceOf(recipient) - beforeRecipient != amount ||
                beforeVault - IERC20(token).balanceOf(address(this)) != amount) revert UnsupportedTokenBehavior();
        }
    }

    struct RefundRequest { uint64 nonce; bool pending; }
    mapping(uint256 => RefundRequest) public refundRequests;
    event RefundRequested(uint256 indexed escrowId, uint64 indexed nonce, address indexed buyer);
    event RefundDecided(uint256 indexed escrowId, uint64 indexed nonce, address indexed seller, bool accepted);
    event RefundWithdrawn(uint256 indexed escrowId, uint64 indexed nonce, address indexed buyer);
    function supportsMutualRefund() external pure returns (bool) { return true; }
    function _requireRefundOpen(Escrow storage e) private view {
        if (e.status != EscrowStatus.Funded && e.status != EscrowStatus.Delivered && e.status != EscrowStatus.Disputed) revert InvalidState();
    }
    function requestMutualRefund(uint256 id) external nonReentrant {
        Escrow storage e = _escrow(id); if (msg.sender != e.payer) revert NotAuthorized();
        _requireRefundOpen(e); RefundRequest storage request = refundRequests[id];
        if (request.pending || partialRefundRequests[id].pending || settlementRequests[id].pending) revert InvalidState();
        request.nonce++; request.pending = true;
        emit RefundRequested(id, request.nonce, msg.sender);
    }
    function withdrawMutualRefund(uint256 id, uint64 nonce) external nonReentrant {
        Escrow storage e = _escrow(id); if (msg.sender != e.payer) revert NotAuthorized();
        _requireRefundOpen(e); RefundRequest storage request = refundRequests[id];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        request.pending = false; emit RefundWithdrawn(id, nonce, msg.sender);
    }
    function respondMutualRefund(uint256 id, uint64 nonce, bool accept) external nonReentrant {
        Escrow storage e = _escrow(id); if (msg.sender != e.payee) revert NotAuthorized();
        _requireRefundOpen(e); RefundRequest storage request = refundRequests[id];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        request.pending = false; emit RefundDecided(id, nonce, msg.sender, accept);
        if (accept) _closeRefund(id, e);
    }


    struct PartialRefundRequest { uint64 nonce; bool pending; address requester; uint8 source; uint128 amount; }
    mapping(uint256 => PartialRefundRequest) public partialRefundRequests;
    mapping(uint256 => uint128) public partialBuyerRefunded;
    mapping(uint256 => uint128) public partialSellerRefunded;
    event PartialRefundRequested(uint256 indexed escrowId, uint64 indexed nonce, address indexed actor, uint8 source, uint128 amount);
    event PartialRefundDecided(uint256 indexed escrowId, uint64 indexed nonce, address indexed actor, uint8 source, uint128 amount, bool accepted);
    event PartialRefundWithdrawn(uint256 indexed escrowId, uint64 indexed nonce, address indexed actor, uint8 source, uint128 amount);
    function supportsPartialRefund() external pure returns (bool) { return true; }

    /// Both parties consent to the exact source, amount and request nonce.
    /// Only principal is returned; existing fees, terms and deadlines are unchanged.
    function requestPartialRefund(uint256 id, uint8 source, uint128 amount) external nonReentrant {
        Escrow storage e = _escrow(id);
        if (e.payer == address(0) || (msg.sender != e.payer && msg.sender != e.payee)) revert NotAuthorized();
        _requireRefundOpen(e);
        PartialRefundRequest storage request = partialRefundRequests[id];
        if (request.pending || refundRequests[id].pending || settlementRequests[id].pending) revert InvalidState();
        if (source > 1) revert InvalidAmount();
        uint128 remaining = source == 0 ? e.amount : sellerDeposits[id];
        if (amount == 0 || amount >= remaining) revert InvalidAmount();
        request.nonce++; request.pending = true; request.requester = msg.sender; request.source = source; request.amount = amount;
        emit PartialRefundRequested(id, request.nonce, msg.sender, source, amount);
    }

    function withdrawPartialRefund(uint256 id, uint64 nonce) external nonReentrant {
        Escrow storage e = _escrow(id); _requireRefundOpen(e);
        PartialRefundRequest storage request = partialRefundRequests[id];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        if (msg.sender != request.requester) revert NotAuthorized();
        request.pending = false;
        emit PartialRefundWithdrawn(id, nonce, msg.sender, request.source, request.amount);
    }

    function respondPartialRefund(uint256 id, uint64 nonce, bool accept) external nonReentrant {
        Escrow storage e = _escrow(id); _requireRefundOpen(e);
        PartialRefundRequest storage request = partialRefundRequests[id];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        if ((msg.sender != e.payer && msg.sender != e.payee) || msg.sender == request.requester) revert NotAuthorized();
        request.pending = false;
        emit PartialRefundDecided(id, nonce, msg.sender, request.source, request.amount, accept);
        if (!accept) return;
        uint128 amount = request.amount;
        if (request.source == 0) {
            if (amount >= e.amount) revert InvalidAmount();
            e.amount -= amount; partialBuyerRefunded[id] += amount;
            _sendAsset(e.token, e.payer, amount);
        } else {
            if (amount >= sellerDeposits[id]) revert InvalidAmount();
            sellerDeposits[id] -= amount; partialSellerRefunded[id] += amount;
            _sendAsset(e.token, e.payee, amount);
        }
        // A prior completion consent must not silently apply after a principal adjustment.
        completionApproval[id][e.payer] = false; completionApproval[id][e.payee] = false;
    }

    function _validateDeadline(uint64 deadline) private view {
        if (deadline < block.timestamp + MIN_DEADLINE || deadline > block.timestamp + MAX_DEADLINE) revert InvalidDeadline();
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
        Escrow storage e = _escrow(id);
        if (e.payer == address(0) || (msg.sender != e.payer && msg.sender != e.payee)) revert NotAuthorized();
        _requireRefundOpen(e);
        SettlementRequest storage request = settlementRequests[id];
        if (request.pending || refundRequests[id].pending || partialRefundRequests[id].pending) revert InvalidState();
        if (kind == 0) {
            if (source > 1) revert InvalidAmount();
            uint128 remaining = source == 0 ? e.amount : sellerDeposits[id];
            if (payment == 0 || payment > remaining) revert InvalidAmount();
        } else if (kind != 1 || source != 0 || payment != 0) revert InvalidAmount();
        request.nonce++; request.pending = true; request.requester = msg.sender;
        request.kind = kind; request.source = source; request.payment = payment; request.finalized = false;
        emit SettlementRequested(id, request.nonce, msg.sender, kind, source, payment);
    }

    function withdrawSettlement(uint256 id, uint64 nonce) external nonReentrant {
        Escrow storage e = _escrow(id); _requireRefundOpen(e);
        SettlementRequest storage request = settlementRequests[id];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        if (msg.sender != request.requester) revert NotAuthorized();
        request.pending = false;
        emit SettlementWithdrawn(id, nonce, msg.sender, request.kind, request.source, request.payment);
    }

    function respondSettlement(uint256 id, uint64 nonce, bool accept) external nonReentrant {
        Escrow storage e = _escrow(id); _requireRefundOpen(e);
        SettlementRequest storage request = settlementRequests[id];
        if (!request.pending || request.nonce != nonce) revert InvalidState();
        if ((msg.sender != e.payer && msg.sender != e.payee) || msg.sender == request.requester) revert NotAuthorized();
        request.pending = false;
        emit SettlementDecided(id, nonce, msg.sender, request.kind, request.source, request.payment, accept);
        if (!accept) return;
        request.finalized = true;
        if (request.kind == 1) { _closeRefund(id, e); return; }
        uint256 buyerReturn = uint256(e.amount) + e.arbiterReward;
        uint256 sellerReturn = sellerDeposits[id];
        if (request.source == 0) {
            if (request.payment > e.amount) revert InvalidAmount();
            buyerReturn -= request.payment; sellerReturn += request.payment;
        } else {
            if (request.payment > sellerDeposits[id]) revert InvalidAmount();
            buyerReturn += request.payment; sellerReturn -= request.payment;
        }
        e.status = EscrowStatus.Released; e.closedAt = uint64(block.timestamp);
        _sendAsset(e.token, e.payer, buyerReturn);
        _sendAsset(e.token, e.payee, sellerReturn);
        _sendAsset(e.token, FEE_RECIPIENT, e.serviceFee);
        emit EscrowStatusChanged(id, e.status, msg.sender, uint64(block.timestamp));
    }

}
