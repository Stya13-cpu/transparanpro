# TransparanPro

Escrow pengadaan pemerintah dengan pencairan dana bertahap (milestone) berbasis blockchain.
Proyek Akhir (UAS) Mata Kuliah Blockchain, Program Studi Sistem Informasi, Universitas Pancasakti Tegal.

## Ringkasan

Dana proyek disetor admin ke smart contract (escrow) dan hanya cair ke vendor setelah tiap milestone
dibuktikan dan disetujui auditor. Setelah semua milestone lunas, vendor menerima NFT (ERC-721) sebagai
sertifikat penyelesaian proyek.

| Peran | Hak |
|---|---|
| Admin (owner) | Membuat proyek dan menyetor dana penuh, mendaftarkan auditor |
| Vendor | Mengunggah bukti progres (CID IPFS) untuk milestone berikutnya |
| Auditor | Menyetujui milestone, sehingga dana cair ke vendor |

## Arsitektur

UI (HTML/CSS/JS) <-> Ethers.js v6 <-> MetaMask <-> Smart Contract (Solidity, Sepolia) <-> IPFS (Pinata)

## Struktur Repository

```
transparanpro/
├── index.html                      antarmuka web
├── app.js                          integrasi Ethers.js, MetaMask, dan Pinata
├── contracts/
│   ├── TransparanPro.sol           smart contract utama (di-deploy ke Sepolia)
│   └── test/
│       ├── VulnerableEscrow.sol    versi SENGAJA rentan, hanya untuk demo serangan
│       └── ReentrancyAttacker.sol  kontrak penyerang untuk pengujian
├── test/
│   ├── TransparanPro.test.js       21 unit test fungsi kontrak
│   └── Reentrancy.test.js          3 test demo serangan reentrancy
├── hardhat.config.js
├── package.json
└── README.md
```

Smart contract: Solidity ^0.8.20, OpenZeppelin v5 (`ERC721URIStorage`, `Ownable`, `ReentrancyGuard`).

## Deployment

- Jaringan: Ethereum Sepolia Testnet
- Alamat kontrak: `0x9CAD1aF8ff921Dfc058b70f6be9e6828adbcD0c7`
- Etherscan (terverifikasi): https://sepolia.etherscan.io/address/0x9CAD1aF8ff921Dfc058b70f6be9e6828adbcD0c7#code

## Fitur Keamanan

- Pola Checks-Effects-Interactions pada `approveMilestone`, ditambah `ReentrancyGuard` (`nonReentrant`)
- Hak akses lewat modifier `onlyOwner`, `onlyAuditor`, dan `onlyVendor`
- Custom error: `NotAuditor`, `NotVendor`, `WrongOrder`, `NotSubmitted`, `WrongFunding`, `InvalidInput`, `ProjectNotFound`, `TransferFailed`
- Milestone harus berurutan; dana yang disetor harus sama dengan total milestone
- Aritmetika Solidity 0.8 (pemeriksaan overflow bawaan)

## Menjalankan Aplikasi (Frontend)

1. Pasang ekstensi MetaMask dan pindah ke jaringan Sepolia. Minta Sepolia ETH dari faucet.
2. Jalankan frontend lewat server lokal, misalnya `npx serve .` atau ekstensi Live Server di VS Code,
   lalu buka alamatnya di browser. Jangan buka `index.html` langsung (`file://`).
3. Klik **Hubungkan MetaMask**.
4. Untuk mengunggah berkas ke IPFS, buat API Key di pinata.cloud dan tempel **JWT** di kolom Pinata JWT
   pada aplikasi. JWT hanya disimpan di browser dan tidak ada di kode sumber.

## Menjalankan Unit Test (Hardhat)

Kebutuhan: Node.js 20 LTS dan koneksi internet (untuk pemasangan awal dan unduhan compiler).

```bash
npm install
npx hardhat test
```

Pada Windows, gunakan Command Prompt jika PowerShell memblokir `npm`. Pengujian berjalan di jaringan
lokal Hardhat (bukan Sepolia) sehingga tidak memerlukan MetaMask maupun ETH.

Hasil yang diharapkan: **24 passing**, yaitu:

| Kelompok | Jumlah | Isi |
|---|---|---|
| Deployment dan access control | 3 | owner, nama/simbol token, `setAuditor` |
| `createProject` | 5 | data tersimpan, `WrongFunding`, `InvalidInput`, non-owner, overflow (Panic 0x11) |
| `submitEvidence` | 5 | bukti tercatat, `NotVendor`, `WrongOrder`, CID kosong, `ProjectNotFound` |
| `approveMilestone` | 6 | `NotAuditor`, `NotSubmitted`, `WrongOrder`, dana cair, event, tidak dibayar dua kali |
| Penyelesaian proyek dan NFT | 1 | NFT ERC-721 dicetak ke vendor saat milestone terakhir |
| View function | 1 | `ProjectNotFound` |
| Demo reentrancy | 3 | lihat bagian berikut |

## Demo Serangan Reentrancy

`contracts/test/VulnerableEscrow.sol` adalah versi sengaja rentan (dana dikirim sebelum status
diperbarui), dan `ReentrancyAttacker.sol` adalah kontrak penyerang yang memanggil ulang
`approveMilestone` hingga 5 kali. Skenario: escrow menampung 0,6 ETH, sedangkan hak penyerang hanya 0,1 ETH.

| Target | Hasil |
|---|---|
| `VulnerableEscrow` | Penyerang menerima 0,6 ETH, escrow habis (serangan berhasil) |
| `TransparanPro` | Penyerang hanya menerima 0,1 ETH, re-entry ditolak, escrow tersisa 0,5 ETH |
| `TransparanPro` (re-entry tidak ditangkap) | Transaksi di-revert dengan `TransferFailed`, tidak ada dana keluar |

> **Peringatan:** `VulnerableEscrow` hanya untuk pembelajaran. Jangan di-deploy ke jaringan mana pun.

## Pengujian Manual Alur DApp (Sepolia)

1. Admin mendaftarkan auditor (`setAuditor`).
2. Admin membuat proyek dan menyetor dana (`createProject`).
3. Vendor mengunggah bukti milestone (`submitEvidence`).
4. Auditor menyetujui dan mencairkan dana (`approveMilestone`).
5. Setelah milestone terakhir cair, NFT sertifikat diterbitkan ke vendor.

Kasus gagal yang diuji manual (ditolak kontrak): akun non-owner memanggil `setAuditor`
(`OwnableUnauthorizedAccount`), akun non-auditor memanggil `approveMilestone` (`NotAuditor`),
bukti milestone dilompati (`WrongOrder`), dan setoran tidak sama dengan total milestone (`WrongFunding`).

## Keterbatasan

- Berjalan di testnet dan belum diaudit secara profesional.
- Belum ada penolakan milestone, pembatalan proyek, atau pengembalian dana.
- Pengujian otomatis berjalan di jaringan lokal; cakupan kode (coverage) belum diukur.
- Token Pinata dimasukkan lewat browser sehingga hanya layak untuk demonstrasi.

## Pengembang

Nama: Eka Stya Ningsih
NIM: 6724600003
Program Studi Sistem Informasi, Universitas Pancasakti Tegal
