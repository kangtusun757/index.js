const express = require('express');
const { default: makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion, delay } = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => {
    res.send('Server WA Pairing API berjalan! Gunakan endpoint /pair?nomor=628xxxxxxxxxx untuk mendapatkan kode.');
});

app.get('/pair', async (req, res) => {
    let nomor = req.query.nomor;
    
    // Validasi input nomor
    if (!nomor) {
        return res.status(400).json({ 
            status: false, 
            pesan: 'Masukkan parameter nomor! Contoh: /pair?nomor=6281234567890' 
        });
    }

    // Bersihkan karakter selain angka
    nomor = nomor.replace(/[^0-9]/g, '');
    const sessionDir = `./sesi_${nomor}`;

    try {
        const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
        const { version } = await fetchLatestBaileysVersion();

        const sock = makeWASocket({
            version,
            logger: pino({ level: 'silent' }),
            printQRInTerminal: false,
            auth: state,
            browser: ['Ubuntu', 'Chrome', '20.0.04']
        });

        sock.ev.on('creds.update', saveCreds);

        // Pantau status koneksi
        sock.ev.on('connection.update', (update) => {
            const { connection, lastDisconnect } = update;
            if (connection === 'open') {
                console.log(`Nomor ${nomor} berhasil terhubung!`);
            }
            if (connection === 'close') {
                console.log(`Koneksi ${nomor} terputus.`);
            }
        });

        // Minta kode pairing jika belum terdaftar
        if (!sock.authState.creds.registered) {
            await delay(3000); // Tunggu 3 detik agar socket siap
            const code = await sock.requestPairingCode(nomor);
            return res.json({ 
                status: true, 
                nomor: nomor, 
                pairing_code: code 
            });
        } else {
            return res.json({ 
                status: true, 
                pesan: 'Nomor ini sudah tertaut sebelumnya.' 
            });
        }

    } catch (error) {
        console.error(error);
        // Hapus folder sesi jika gagal agar tidak nyangkut
        if (fs.existsSync(sessionDir)) {
            fs.rmSync(sessionDir, { recursive: true, force: true });
        }
        return res.status(500).json({ 
            status: false, 
            pesan: 'Gagal meminta kode pairing', 
            error: error.message 
        });
    }
});

app.listen(PORT, () => {
    console.log(`Server berjalan di port ${PORT}`);
});
