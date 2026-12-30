<?php
// Salin ke satu tingkat di atas folder repo sebagai tilang-config.php (izin 0600). Jangan masukkan ke git.
return [
    'dsn' => 'mysql:host=localhost;dbname=NAMA_DB;charset=utf8mb4',
    'user' => 'USER_DB',
    'pass' => 'SANDI_DB',
    // Untuk membuat admin pertama lewat masuk.html#buat=TOKEN. Tidak berlaku lagi setelah ada pengguna.
    'token_awal' => '',
    // Opsional: alamat aplikasi dan alamat pengirim pada email notifikasi
    // 'alamat' => 'https://contoh.com',
    // 'email_dari' => 'noreply@contoh.com',
];
