// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title TransparanPro - Escrow pengadaan pemerintah dengan pencairan bertahap (milestone)
/// @notice Owner = admin/instansi, Auditor = verifikator, Vendor = pelaksana proyek.
///         Saat semua milestone lunas, vendor menerima NFT ERC-721 sebagai sertifikat penyelesaian.
contract TransparanPro is ERC721URIStorage, Ownable, ReentrancyGuard {
    enum Status { Pending, Submitted, Paid }

    struct Milestone {
        string title;
        uint256 amount;
        string evidenceCID; // CID IPFS bukti progres
        Status status;
    }

    struct Project {
        uint256 id;
        string name;
        address vendor;
        string contractCID; // CID IPFS dokumen kontrak
        uint256 total;
        uint256 paid;
        uint256 doneCount;
        uint256 milestoneCount;
        bool completed;
    }

    uint256 public projectCount;
    uint256 private _nextTokenId;
    mapping(uint256 => Project) private _projects;
    mapping(uint256 => Milestone[]) private _milestones;
    mapping(address => bool) public auditors;

    error NotAuditor();
    error NotVendor();
    error ProjectNotFound();
    error InvalidInput();
    error WrongFunding(uint256 expected, uint256 sent);
    error WrongOrder(uint256 expectedIndex);
    error NotSubmitted();
    error TransferFailed();

    event ProjectCreated(uint256 indexed id, address indexed vendor, uint256 total);
    event EvidenceSubmitted(uint256 indexed id, uint256 index, string cid);
    event MilestonePaid(uint256 indexed id, uint256 index, uint256 amount);
    event ProjectCompleted(uint256 indexed id, uint256 tokenId);
    event AuditorSet(address indexed auditor, bool active);

    modifier onlyAuditor() {
        if (!auditors[msg.sender]) revert NotAuditor();
        _;
    }

    modifier onlyVendor(uint256 id) {
        if (_projects[id].vendor != msg.sender) revert NotVendor();
        _;
    }

    modifier exists(uint256 id) {
        if (id == 0 || id > projectCount) revert ProjectNotFound();
        _;
    }

    constructor() ERC721("Sertifikat Proyek TransparanPro", "TPRO") Ownable(msg.sender) {}

    function setAuditor(address account, bool active) external onlyOwner {
        auditors[account] = active;
        emit AuditorSet(account, active);
    }

    /// @notice Admin membuat proyek dan menyetor dana penuh ke escrow.
    function createProject(
        string calldata name,
        address vendor,
        string calldata contractCID,
        string[] calldata titles,
        uint256[] calldata amounts
    ) external payable onlyOwner {
        if (vendor == address(0) || titles.length == 0 || titles.length != amounts.length) revert InvalidInput();

        uint256 total;
        uint256 id = ++projectCount;
        for (uint256 i = 0; i < amounts.length; i++) {
            if (amounts[i] == 0) revert InvalidInput();
            total += amounts[i];
            _milestones[id].push(Milestone(titles[i], amounts[i], "", Status.Pending));
        }
        if (msg.value != total) revert WrongFunding(total, msg.value);

        _projects[id] = Project(id, name, vendor, contractCID, total, 0, 0, titles.length, false);
        emit ProjectCreated(id, vendor, total);
    }

    /// @notice Vendor mengunggah bukti progres (CID IPFS) untuk milestone berikutnya.
    function submitEvidence(uint256 id, uint256 index, string calldata cid)
        external exists(id) onlyVendor(id)
    {
        Project storage p = _projects[id];
        if (index != p.doneCount) revert WrongOrder(p.doneCount);
        if (bytes(cid).length == 0) revert InvalidInput();
        Milestone storage m = _milestones[id][index];
        m.evidenceCID = cid;
        m.status = Status.Submitted;
        emit EvidenceSubmitted(id, index, cid);
    }

    /// @notice Auditor menyetujui milestone -> dana cair ke vendor.
    /// @dev Pola Checks-Effects-Interactions + ReentrancyGuard.
    function approveMilestone(uint256 id, uint256 index)
        external exists(id) onlyAuditor nonReentrant
    {
        Project storage p = _projects[id];
        Milestone storage m = _milestones[id][index];

        // CHECKS
        if (index != p.doneCount) revert WrongOrder(p.doneCount);
        if (m.status != Status.Submitted) revert NotSubmitted();

        // EFFECTS
        m.status = Status.Paid;
        p.paid += m.amount;
        p.doneCount++;
        bool done = p.doneCount == p.milestoneCount;
        if (done) p.completed = true;
        uint256 amount = m.amount;
        address vendor = p.vendor;

        // INTERACTIONS
        (bool ok, ) = payable(vendor).call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit MilestonePaid(id, index, amount);

        if (done) {
            uint256 tokenId = ++_nextTokenId;
            _safeMint(vendor, tokenId);
            _setTokenURI(tokenId, string.concat("ipfs://", m.evidenceCID));
            emit ProjectCompleted(id, tokenId);
        }
    }

    function getProject(uint256 id) external view exists(id) returns (Project memory) {
        return _projects[id];
    }

    function getMilestones(uint256 id) external view exists(id) returns (Milestone[] memory) {
        return _milestones[id];
    }
}
