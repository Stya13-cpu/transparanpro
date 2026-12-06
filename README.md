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

## Berkas

- `TransparanPro.sol`: smart contract (Solidity ^0.8.20, OpenZeppelin v5: ERC721URIStorage, Ownable, ReentrancyGuard)
- `index.html`: antarmuka web
- `app.js`: integrasi Ethers.js, MetaMask, dan Pinata

## Deployment

- Jaringan: Ethereum Sepolia Testnet
- Alamat kontrak: `0x9CAD1aF8ff921Dfc058b70f6be9e6828adbcD0c7`
- Etherscan (terverifikasi): https://sepolia.etherscan.io/address/0x9CAD1aF8ff921Dfc058b70f6be9e6828adbcD0c7#code

## Fitur Keamanan

- Pola Checks-Effects-Interactions pada `approveMilestone`, ditambah `ReentrancyGuard` (`nonReentrant`)
- Hak akses lewat modifier `onlyOwner`, `onlyAuditor`, dan `onlyVendor`
- Custom error: `NotAuditor`, `NotVendor`, `WrongOrder`, `NotSubmitted`, `WrongFunding`, `InvalidInput`, `ProjectNotFound`
- Milestone harus berurutan; dana yang disetor harus sama dengan total milestone

## Cara Menjalankan

1. Pasang ekstensi MetaMask dan pindah ke jaringan Sepolia. Minta Sepolia ETH dari faucet.
2. Jalankan frontend lewat server lokal, misalnya `npx serve .` atau ekstensi Live Server di VS Code,
   lalu buka alamatnya di browser. Jangan buka `index.html` langsung (`file://`).
3. Klik **Hubungkan MetaMask**.
4. Untuk mengunggah berkas ke IPFS, buat API Key di pinata.cloud dan tempel **JWT** di kolom Pinata JWT
   pada aplikasi. JWT hanya disimpan di browser dan tidak ada di kode sumber.

## Alur Pengujian

1. Admin mendaftarkan auditor (`setAuditor`).
2. Admin membuat proyek dan menyetor dana (`createProject`).
3. Vendor mengunggah bukti milestone (`submitEvidence`).
4. Auditor menyetujui dan mencairkan dana (`approveMilestone`).
5. Setelah milestone terakhir cair, NFT sertifikat diterbitkan ke vendor.

Pengujian kasus gagal yang sudah dilakukan (ditolak kontrak): akun non-owner memanggil `setAuditor`
(`OwnableUnauthorizedAccount`), akun non-auditor memanggil `approveMilestone` (`NotAuditor`),
bukti milestone dilompati (`WrongOrder`), dan setoran tidak sama dengan total milestone (`WrongFunding`).

## Pengembang

Nama: Eka Stya Ningsih
NIM: 6724600003
Program Studi Sistem Informasi, Universitas Pancasakti Tegal
