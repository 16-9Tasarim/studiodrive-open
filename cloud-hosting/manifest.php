<?php
declare(strict_types=1);
// Shared hosting does not map .webmanifest to a MIME type; serve it explicitly.
header('Content-Type: application/manifest+json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: public, max-age=300');
readfile(__DIR__.'/manifest.webmanifest');
