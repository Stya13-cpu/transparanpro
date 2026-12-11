const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");

const E = ethers.parseEther;

async function deployFixture() {
  const [owner, vendor, auditor, other] = await ethers.getSigners();
  const c = await (await ethers.getContractFactory("TransparanPro")).deploy();
  await c.setAuditor(auditor.address, true);
  return { c, owner, vendor, auditor, other };
}

async function projectFixture() {
  const f = await deployFixture();
  await f.c.createProject("Proyek A", f.vendor.address, "cidKontrak", ["Tahap 1", "Tahap 2"], [E("0.1"), E("0.1")], { value: E("0.2") });
  return f;
}

describe("TransparanPro", function () {
  describe("Deployment dan access control", function () {
    it("menetapkan owner, nama, dan simbol token", async function () {
      const { c, owner } = await loadFixture(deployFixture);
      expect(await c.owner()).to.equal(owner.address);
      expect(await c.name()).to.equal("Sertifikat Proyek TransparanPro");
      expect(await c.symbol()).to.equal("TPRO");
      expect(await c.projectCount()).to.equal(0);
    });

    it("owner dapat menambah auditor dan event AuditorSet terpancar", async function () {
      const { c, other } = await loadFixture(deployFixture);
      await expect(c.setAuditor(other.address, true)).to.emit(c, "AuditorSet").withArgs(other.address, true);
      expect(await c.auditors(other.address)).to.equal(true);
    });

    it("non-owner tidak dapat menambah auditor (OwnableUnauthorizedAccount)", async function () {
      const { c, other } = await loadFixture(deployFixture);
      await expect(c.connect(other).setAuditor(other.address, true))
        .to.be.revertedWithCustomError(c, "OwnableUnauthorizedAccount").withArgs(other.address);
    });
  });

  describe("createProject", function () {
    it("membuat proyek, menyimpan data, dan menahan dana di escrow", async function () {
      const { c, vendor } = await loadFixture(deployFixture);
      await expect(c.createProject("Proyek A", vendor.address, "cidKontrak", ["Tahap 1", "Tahap 2"], [E("0.1"), E("0.1")], { value: E("0.2") }))
        .to.emit(c, "ProjectCreated").withArgs(1, vendor.address, E("0.2"));
      const p = await c.getProject(1);
      expect(p.name).to.equal("Proyek A");
      expect(p.vendor).to.equal(vendor.address);
      expect(p.contractCID).to.equal("cidKontrak");
      expect(p.total).to.equal(E("0.2"));
      expect(p.paid).to.equal(0);
      expect(p.milestoneCount).to.equal(2);
      expect(p.completed).to.equal(false);
      expect(await ethers.provider.getBalance(await c.getAddress())).to.equal(E("0.2"));
      const ms = await c.getMilestones(1);
      expect(ms.length).to.equal(2);
      expect(ms[0].title).to.equal("Tahap 1");
      expect(ms[0].status).to.equal(0);
    });

    it("ditolak jika dana tidak sama dengan total milestone (WrongFunding)", async function () {
      const { c, vendor } = await loadFixture(deployFixture);
      await expect(c.createProject("P", vendor.address, "cid", ["T1"], [E("0.1")], { value: 0 }))
        .to.be.revertedWithCustomError(c, "WrongFunding").withArgs(E("0.1"), 0);
    });

    it("ditolak untuk input tidak valid (InvalidInput)", async function () {
      const { c, vendor } = await loadFixture(deployFixture);
      await expect(c.createProject("P", ethers.ZeroAddress, "cid", ["T1"], [E("0.1")], { value: E("0.1") }))
        .to.be.revertedWithCustomError(c, "InvalidInput");
      await expect(c.createProject("P", vendor.address, "cid", [], [], { value: 0 }))
        .to.be.revertedWithCustomError(c, "InvalidInput");
      await expect(c.createProject("P", vendor.address, "cid", ["T1", "T2"], [E("0.1")], { value: E("0.1") }))
        .to.be.revertedWithCustomError(c, "InvalidInput");
      await expect(c.createProject("P", vendor.address, "cid", ["T1"], [0], { value: 0 }))
        .to.be.revertedWithCustomError(c, "InvalidInput");
    });

    it("ditolak jika dipanggil non-owner", async function () {
      const { c, vendor, other } = await loadFixture(deployFixture);
      await expect(c.connect(other).createProject("P", vendor.address, "cid", ["T1"], [E("0.1")], { value: E("0.1") }))
        .to.be.revertedWithCustomError(c, "OwnableUnauthorizedAccount");
    });

    it("overflow aritmetika dibatalkan otomatis (Panic 0x11)", async function () {
      const { c, vendor } = await loadFixture(deployFixture);
      await expect(c.createProject("P", vendor.address, "cid", ["T1", "T2"], [ethers.MaxUint256, 1n], { value: 0 }))
        .to.be.revertedWithPanic(0x11);
    });
  });

  describe("submitEvidence", function () {
    it("vendor dapat mengunggah bukti untuk milestone berjalan", async function () {
      const { c, vendor } = await loadFixture(projectFixture);
      await expect(c.connect(vendor).submitEvidence(1, 0, "cidBukti1"))
        .to.emit(c, "EvidenceSubmitted").withArgs(1, 0, "cidBukti1");
      const ms = await c.getMilestones(1);
      expect(ms[0].evidenceCID).to.equal("cidBukti1");
      expect(ms[0].status).to.equal(1); // Submitted
    });

    it("ditolak jika bukan vendor proyek (NotVendor)", async function () {
      const { c, other } = await loadFixture(projectFixture);
      await expect(c.connect(other).submitEvidence(1, 0, "cid")).to.be.revertedWithCustomError(c, "NotVendor");
    });

    it("ditolak jika melompati urutan (WrongOrder)", async function () {
      const { c, vendor } = await loadFixture(projectFixture);
      await expect(c.connect(vendor).submitEvidence(1, 1, "cid"))
        .to.be.revertedWithCustomError(c, "WrongOrder").withArgs(0);
    });

    it("ditolak jika CID kosong (InvalidInput)", async function () {
      const { c, vendor } = await loadFixture(projectFixture);
      await expect(c.connect(vendor).submitEvidence(1, 0, "")).to.be.revertedWithCustomError(c, "InvalidInput");
    });

    it("ditolak untuk proyek yang tidak ada (ProjectNotFound)", async function () {
      const { c, vendor } = await loadFixture(projectFixture);
      await expect(c.connect(vendor).submitEvidence(99, 0, "cid")).to.be.revertedWithCustomError(c, "ProjectNotFound");
    });
  });

  describe("approveMilestone", function () {
    it("ditolak jika bukan auditor (NotAuditor)", async function () {
      const { c, other } = await loadFixture(projectFixture);
      await expect(c.connect(other).approveMilestone(1, 0)).to.be.revertedWithCustomError(c, "NotAuditor");
    });

    it("ditolak jika bukti belum diunggah (NotSubmitted)", async function () {
      const { c, auditor } = await loadFixture(projectFixture);
      await expect(c.connect(auditor).approveMilestone(1, 0)).to.be.revertedWithCustomError(c, "NotSubmitted");
    });

    it("ditolak jika tidak berurutan (WrongOrder)", async function () {
      const { c, auditor } = await loadFixture(projectFixture);
      await expect(c.connect(auditor).approveMilestone(1, 1))
        .to.be.revertedWithCustomError(c, "WrongOrder").withArgs(0);
    });

    it("mencairkan dana milestone ke vendor dan memperbarui status", async function () {
      const { c, vendor, auditor } = await loadFixture(projectFixture);
      await c.connect(vendor).submitEvidence(1, 0, "cidBukti1");
      const addr = await c.getAddress();
      await expect(c.connect(auditor).approveMilestone(1, 0))
        .to.changeEtherBalances([vendor.address, addr], [E("0.1"), -E("0.1")]);
      const p = await c.getProject(1);
      expect(p.paid).to.equal(E("0.1"));
      expect(p.doneCount).to.equal(1);
      expect(p.completed).to.equal(false);
      expect((await c.getMilestones(1))[0].status).to.equal(2); // Paid
    });

    it("memancarkan event MilestonePaid", async function () {
      const { c, vendor, auditor } = await loadFixture(projectFixture);
      await c.connect(vendor).submitEvidence(1, 0, "cidBukti1");
      await expect(c.connect(auditor).approveMilestone(1, 0))
        .to.emit(c, "MilestonePaid").withArgs(1, 0, E("0.1"));
    });

    it("milestone yang sudah dibayar tidak dapat dibayar dua kali", async function () {
      const { c, vendor, auditor } = await loadFixture(projectFixture);
      await c.connect(vendor).submitEvidence(1, 0, "cidBukti1");
      await c.connect(auditor).approveMilestone(1, 0);
      await expect(c.connect(auditor).approveMilestone(1, 0))
        .to.be.revertedWithCustomError(c, "WrongOrder").withArgs(1);
    });
  });

  describe("Penyelesaian proyek dan NFT ERC-721", function () {
    it("mencetak NFT ke vendor saat milestone terakhir dibayar", async function () {
      const { c, vendor, auditor } = await loadFixture(projectFixture);
      await c.connect(vendor).submitEvidence(1, 0, "cidBukti1");
      await c.connect(auditor).approveMilestone(1, 0);
      await c.connect(vendor).submitEvidence(1, 1, "cidBukti2");
      await expect(c.connect(auditor).approveMilestone(1, 1))
        .to.emit(c, "ProjectCompleted").withArgs(1, 1);

      const p = await c.getProject(1);
      expect(p.completed).to.equal(true);
      expect(p.paid).to.equal(p.total);
      expect(await c.ownerOf(1)).to.equal(vendor.address);
      expect(await c.balanceOf(vendor.address)).to.equal(1);
      expect(await c.tokenURI(1)).to.equal("ipfs://cidBukti2");
      expect(await ethers.provider.getBalance(await c.getAddress())).to.equal(0);
    });
  });

  describe("View function", function () {
    it("proyek yang tidak ada ditolak (ProjectNotFound)", async function () {
      const { c } = await loadFixture(deployFixture);
      await expect(c.getProject(99)).to.be.revertedWithCustomError(c, "ProjectNotFound");
      await expect(c.getMilestones(0)).to.be.revertedWithCustomError(c, "ProjectNotFound");
    });
  });
});
