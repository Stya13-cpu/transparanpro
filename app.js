// ===== Konfigurasi =====
const CONTRACT_ADDRESS = "0x9CAD1aF8ff921Dfc058b70f6be9e6828adbcD0c7"; // ganti setelah deploy ke Sepolia
const SEPOLIA_CHAIN_ID = 11155111n;
const GATEWAY = "https://gateway.pinata.cloud/ipfs/";
const ABI = [
  "function owner() view returns (address)",
  "function auditors(address) view returns (bool)",
  "function projectCount() view returns (uint256)",
  "function getProject(uint256 id) view returns (tuple(uint256 id,string name,address vendor,string contractCID,uint256 total,uint256 paid,uint256 doneCount,uint256 milestoneCount,bool completed))",
  "function getMilestones(uint256 id) view returns (tuple(string title,uint256 amount,string evidenceCID,uint8 status)[])",
  "function setAuditor(address account,bool active)",
  "function createProject(string name,address vendor,string contractCID,string[] titles,uint256[] amounts) payable",
  "function submitEvidence(uint256 id,uint256 index,string cid)",
  "function approveMilestone(uint256 id,uint256 index)",
  "event ProjectCreated(uint256 indexed id,address indexed vendor,uint256 total)",
  "event EvidenceSubmitted(uint256 indexed id,uint256 index,string cid)",
  "event MilestonePaid(uint256 indexed id,uint256 index,uint256 amount)",
  "event ProjectCompleted(uint256 indexed id,uint256 tokenId)"
];
const STATUS = ["Pending", "Submitted", "Paid"];
const STATUS_ID = ["Belum dikerjakan", "Menunggu verifikasi", "Sudah dicairkan"];

let provider, signer, contract, me = "", isOwner = false, isAuditor = false;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = (a) => a.slice(0, 6) + "…" + a.slice(-4);

function toast(msg, ms = 5000) {
  const t = $("toast"); t.textContent = msg; t.style.display = "block";
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = "none"), ms);
}

// ===== Autentikasi: koneksi MetaMask =====
async function connectWallet() {
  if (window.ethereum == null) return toast("MetaMask tidak terdeteksi. Pasang ekstensi MetaMask dulu.");
  try {
    provider = new ethers.BrowserProvider(window.ethereum);
    await provider.send("eth_requestAccounts", []);
    const net = await provider.getNetwork();
    if (net.chainId !== SEPOLIA_CHAIN_ID) {
      $("walletStatus").textContent = "Jaringan salah";
      try {
        await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xaa36a7" }] });
        provider = new ethers.BrowserProvider(window.ethereum);
      } catch { return toast("Pindahkan MetaMask ke jaringan Sepolia Testnet."); }
    }
    signer = await provider.getSigner();
    me = await signer.getAddress();
    contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);
    isOwner = (await contract.owner()).toLowerCase() === me.toLowerCase();
    isAuditor = await contract.auditors(me);

    $("walletStatus").textContent = "Sepolia · " + short(me);
    const role = $("roleChip"); role.classList.remove("hide");
    role.textContent = isOwner ? "Peran: Admin" : isAuditor ? "Peran: Auditor" : "Peran: Publik / Vendor";
    $("adminPanel").classList.toggle("hide", !isOwner);
    setupEvents();
    await readData();
  } catch (e) { handleError(e); }
}

// ===== Read: baca data dari blockchain (gratis gas) =====
async function readData() {
  if (!contract) return toast("Hubungkan wallet terlebih dahulu.");
  try {
    const n = Number(await contract.projectCount());
    const list = [];
    for (let i = 1; i <= n; i++) list.push([await contract.getProject(i), await contract.getMilestones(i)]);
    let locked = 0n, paid = 0n;
    list.forEach(([p]) => { paid += p.paid; locked += p.total - p.paid; });
    $("stCount").textContent = n;
    $("stLocked").textContent = ethers.formatEther(locked) + " ETH";
    $("stPaid").textContent = ethers.formatEther(paid) + " ETH";
    render(list.reverse());
  } catch (e) { handleError(e); }
}

function render(list) {
  const box = $("projects");
  if (!list.length) { box.innerHTML = '<div class="panel empty">Belum ada proyek. Admin dapat membuat proyek pertama.</div>'; return; }
  box.innerHTML = list.map(([p, ms]) => {
    const isVendor = p.vendor.toLowerCase() === me.toLowerCase();
    const rows = ms.map((m, i) => {
      const s = STATUS[Number(m.status)];
      let act = "";
      if (s === "Pending" && isVendor && i === Number(p.doneCount))
        act = `<input type="file" id="ev-${p.id}-${i}" style="width:200px"><button data-ev="${p.id}:${i}">Unggah bukti</button>`;
      if (s === "Submitted" && isAuditor)
        act = `<button class="go" data-ap="${p.id}:${i}">Setujui &amp; cairkan</button>`;
      const link = m.evidenceCID ? ` · <a href="${GATEWAY}${esc(m.evidenceCID)}" target="_blank" rel="noopener">bukti</a>` : "";
      return `<div class="ms"><div><b>${esc(m.title)}</b> · ${ethers.formatEther(m.amount)} ETH${link}</div>
        <div><span class="badge ${s}">${STATUS_ID[Number(m.status)]}</span></div>
        ${act ? `<div style="grid-column:1/-1;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">${act}</div>` : ""}</div>`;
    }).join("");
    const bar = ms.map((m) => `<div class="seg ${STATUS[Number(m.status)]}"></div>`).join("");
    return `<div class="panel">
      <div class="proj-head"><h3>#${p.id} · ${esc(p.name)}</h3>
        <span class="badge ${p.completed ? "Paid" : "Submitted"}">${p.completed ? "Selesai · NFT diterbitkan" : "Berjalan"}</span></div>
      <div class="addr">Vendor: ${esc(p.vendor)} · <a href="${GATEWAY}${esc(p.contractCID)}" target="_blank" rel="noopener">dokumen kontrak</a></div>
      <div class="ledger" aria-label="Progres milestone">${bar}</div>
      <div style="font-size:13px;color:var(--mute)">${ethers.formatEther(p.paid)} dari ${ethers.formatEther(p.total)} ETH cair</div>
      ${rows}</div>`;
  }).join("");
}

// ===== Storage: unggah ke IPFS lewat Pinata =====
async function uploadToPinata(file) {
  const jwt = $("jwt").value.trim();
  if (!jwt) throw new Error("Isi Pinata JWT dulu.");
  if (!file) throw new Error("Pilih berkas dulu.");
  localStorage.setItem("pinataJwt", jwt);
  const fd = new FormData(); fd.append("file", file);
  const res = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", { method: "POST", headers: { Authorization: "Bearer " + jwt }, body: fd });
  if (!res.ok) throw new Error("Upload IPFS gagal (" + res.status + "). Cek JWT Pinata.");
  return (await res.json()).IpfsHash; // CID
}

// ===== Write: transaksi yang butuh tanda tangan MetaMask & gas =====
async function sendTx(label, fn) {
  try {
    toast("⏳ " + label + ": konfirmasi di MetaMask…");
    const tx = await fn();
    toast("📤 Terkirim (" + short(tx.hash) + "). Menunggu blok…", 30000);
    const rc = await tx.wait();
    toast("✅ " + label + " berhasil di blok #" + rc.blockNumber);
    await readData();
  } catch (e) { handleError(e); }
}

async function createProject() {
  if (!contract) return toast("Hubungkan wallet terlebih dahulu.");
  try {
    const name = $("pName").value.trim(), vendor = $("pVendor").value.trim();
    const lines = $("pMs").value.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!name || !ethers.isAddress(vendor) || !lines.length) return toast("Lengkapi nama, alamat vendor yang valid, dan milestone.");
    const titles = [], amounts = [];
    lines.forEach((l) => { const [t, a] = l.split("|"); titles.push(t.trim()); amounts.push(ethers.parseEther((a || "").trim())); });
    const total = amounts.reduce((x, y) => x + y, 0n);
    toast("⏳ Mengunggah dokumen kontrak ke IPFS…");
    const cid = await uploadToPinata($("pFile").files[0]);
    await sendTx("Buat proyek", () => contract.createProject(name, vendor, cid, titles, amounts, { value: total }));
  } catch (e) { handleError(e); }
}

async function submitEvidence(id, idx) {
  try {
    toast("⏳ Mengunggah bukti ke IPFS…");
    const cid = await uploadToPinata($(`ev-${id}-${idx}`).files[0]);
    await sendTx("Unggah bukti", () => contract.submitEvidence(id, idx, cid));
  } catch (e) { handleError(e); }
}

const approve = (id, idx) => sendTx("Cairkan dana", () => contract.approveMilestone(id, idx));
const addAuditor = () => {
  const a = $("aAddr").value.trim();
  if (!ethers.isAddress(a)) return toast("Alamat auditor tidak valid.");
  sendTx("Tambah auditor", () => contract.setAuditor(a, true));
};

// ===== Event listener on-chain =====
function feed(text) {
  const ul = $("feed"); if (ul.firstChild && ul.firstChild.style) ul.innerHTML = "";
  const li = document.createElement("li"); li.textContent = new Date().toLocaleTimeString("id-ID") + " · " + text;
  ul.prepend(li);
}
function setupEvents() {
  contract.removeAllListeners();
  contract.on("ProjectCreated", (id, v, t) => { feed(`Proyek #${id} dibuat (${ethers.formatEther(t)} ETH)`); readData(); });
  contract.on("EvidenceSubmitted", (id, i) => feed(`Bukti milestone ${Number(i) + 1} proyek #${id} diunggah`));
  contract.on("MilestonePaid", (id, i, a) => { feed(`Milestone ${Number(i) + 1} proyek #${id} cair: ${ethers.formatEther(a)} ETH`); readData(); });
  contract.on("ProjectCompleted", (id, t) => feed(`Proyek #${id} selesai, NFT sertifikat #${t} diterbitkan`));
}

// ===== Penanganan error (custom error Solidity ikut diterjemahkan) =====
function handleError(e) {
  console.error(e);
  const name = e.revert?.name || "";
  const map = {
    NotAuditor: "Hanya auditor yang boleh menyetujui milestone.",
    NotVendor: "Hanya vendor proyek ini yang boleh mengunggah bukti.",
    WrongOrder: "Milestone harus dikerjakan berurutan.",
    NotSubmitted: "Bukti belum diunggah vendor.",
    WrongFunding: "Dana yang disetor harus sama dengan total milestone.",
    OwnableUnauthorizedAccount: "Hanya admin yang boleh melakukan ini."
  };
  if (e.code === "ACTION_REJECTED" || e.code === 4001) return toast("❌ Transaksi dibatalkan di MetaMask.");
  if (e.code === "INSUFFICIENT_FUNDS") return toast("⚠️ Saldo Sepolia ETH tidak cukup untuk dana + gas.");
  toast("⚠️ " + (map[name] || e.reason || e.shortMessage || e.message), 7000);
}

$("btnConnect").addEventListener("click", connectWallet);
$("btnRead").addEventListener("click", readData);
$("btnCreate").addEventListener("click", createProject);
$("btnAuditor").addEventListener("click", addAuditor);
$("projects").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.ev) submitEvidence(...b.dataset.ev.split(":").map(Number));
  if (b.dataset.ap) approve(...b.dataset.ap.split(":").map(Number));
});
$("jwt").value = localStorage.getItem("pinataJwt") || "";
