<?php
if(PHP_SAPI!=='cli'){http_response_code(404);exit;}
define('STUDIO_MAINTENANCE',true);
$_SERVER['REQUEST_METHOD']='GET';$_GET=['route'=>'status'];
require __DIR__.'/cloud-api.php';
