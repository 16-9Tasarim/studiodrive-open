<?php
declare(strict_types=1);
// Bulut yapay zekâ sağlayıcıları (Anthropic Claude, OpenAI, Google Gemini) ve medya API'leri (Higgsfield, Magnific).
// API anahtarları yalnızca hosting'de .studio-state/ai/cloud.json içinde (0600) durur;
// tarayıcıya hiçbir zaman geri gönderilmez, yalnızca maskeli hâli gösterilir.
// İstekler sunucudan yapılır; sonuç ajan işleriyle aynı iş dosyasına yazılır,
// böylece tarayıcı tarafı aynı poll akışını kullanır.

const CLOUD_PROVIDERS=['anthropic','openai','gemini'];
const CLOUD_LABELS=['anthropic'=>'Claude','openai'=>'ChatGPT','gemini'=>'Gemini'];
const CLOUD_DEFAULT_TEXT=['anthropic'=>'claude-opus-5-5','openai'=>'gpt-6-sol','gemini'=>'gemini-3.8-flash'];
const CLOUD_DEFAULT_IMAGE=['openai'=>'gpt-image-2','gemini'=>'gemini-3-pro-image'];
const CLOUD_DEFAULT_VIDEO=['gemini'=>'veo-3.1-generate-preview'];
const CLOUD_TIMEOUT=300;
// Bulut seslendirme (2.14.58): Türkçe için yerel motorlardan çok daha doğal. Gemini TTS (ham PCM → WAV) ve OpenAI gpt-4o-mini-tts (MP3).
const CLOUD_TTS_VOICES=['gemini'=>['Kore','Aoede','Leda','Zephyr','Puck','Charon','Fenrir','Orus'],'openai'=>['coral','nova','shimmer','alloy','onyx','echo','sage','ash']];
const CLOUD_TTS_MODELS=['gemini'=>['gemini-3.1-flash-tts-preview','gemini-2.5-flash-preview-tts'],'openai'=>['gpt-4o-mini-tts']];
const CLOUD_VIDEO_TIMEOUT=600;

function cloudCfg():array{
 $c=aiRead('cloud.json');
 $out=['keys'=>[],'text'=>[],'image'=>[],'video'=>[],'updated'=>(int)($c['updated']??0),'by'=>(string)($c['by']??'')];
 foreach(CLOUD_PROVIDERS as$p){
  $out['keys'][$p]=is_string($c['keys'][$p]??null)?$c['keys'][$p]:'';
  $out['text'][$p]=cloudCleanModel($c['text'][$p]??'')?:CLOUD_DEFAULT_TEXT[$p];
  if(isset(CLOUD_DEFAULT_IMAGE[$p]))$out['image'][$p]=cloudCleanModel($c['image'][$p]??'')?:CLOUD_DEFAULT_IMAGE[$p];
  if(isset(CLOUD_DEFAULT_VIDEO[$p]))$out['video'][$p]=cloudCleanModel($c['video'][$p]??'')?:CLOUD_DEFAULT_VIDEO[$p];
 }
 return $out;
}
function cloudCleanModel(mixed $m):string{return is_string($m)&&preg_match('/^[A-Za-z0-9._:\/-]{2,80}$/',$m)?$m:'';}
function cloudCleanKey(mixed $k):string{$k=is_string($k)?trim($k):'';return preg_match('/^[A-Za-z0-9_\-.]{20,400}$/',$k)?$k:'';}
function cloudMask(string $k):string{return $k===''?'':substr($k,0,min(7,strlen($k)-4)).'…'.substr($k,-4);}
function cloudHas(string $p):bool{return in_array($p,CLOUD_PROVIDERS,true)&&cloudCfg()['keys'][$p]!=='';}

// Herkese açık durum: hangi sağlayıcı açık, hangi modeller — anahtar yok.
function cloudPublic():array{
 $c=cloudCfg();$text=[];$image=[];$video=[];$tts=[];
 foreach(CLOUD_PROVIDERS as$p){
  if($c['keys'][$p]==='')continue;
  $text[]=['id'=>'cloud:'.$p,'provider'=>$p,'label'=>CLOUD_LABELS[$p],'model'=>$c['text'][$p]];
  if(isset($c['image'][$p]))$image[]=['id'=>$p,'label'=>CLOUD_LABELS[$p],'model'=>$c['image'][$p]];
  if(isset($c['video'][$p]))$video[]=['id'=>'veo','label'=>'Veo','model'=>$c['video'][$p]];
  if(isset(CLOUD_TTS_VOICES[$p]))$tts[]=['id'=>$p,'label'=>CLOUD_LABELS[$p],'voices'=>CLOUD_TTS_VOICES[$p]];
 }
 $m=mediaPublic();
 return ['text'=>$text,'image'=>array_merge($image,$m['image']),'video'=>array_merge($video,$m['video']),'upscale'=>$m['upscale'],'tts'=>$tts];
}
// Yönetici görünümü: maskeli anahtarlar ve seçili modeller.
function cloudAdminView():array{
 $c=cloudCfg();$out=['providers'=>[],'updated'=>$c['updated'],'by'=>$c['by']];
 foreach(CLOUD_PROVIDERS as$p)$out['providers'][$p]=['label'=>CLOUD_LABELS[$p],'set'=>$c['keys'][$p]!=='','mask'=>cloudMask($c['keys'][$p]),'text'=>$c['text'][$p],'image'=>$c['image'][$p]??null,'video'=>$c['video'][$p]??null,'defaultText'=>CLOUD_DEFAULT_TEXT[$p],'defaultImage'=>CLOUD_DEFAULT_IMAGE[$p]??null];
 $out['media']=mediaAdminView();
 return $out;
}
function cloudSave(array $in,string $email):array{
 return aiLock(function()use($in,$email){
  $c=cloudCfg();$raw=aiRead('cloud.json');
  foreach(CLOUD_PROVIDERS as$p){
   $row=is_array($in[$p]??null)?$in[$p]:[];
   if(!empty($row['clear']))$c['keys'][$p]='';
   elseif(isset($row['key'])&&trim((string)$row['key'])!==''){$k=cloudCleanKey($row['key']);if($k==='')return ['error'=>CLOUD_LABELS[$p].' API anahtarı geçersiz görünüyor.'];$c['keys'][$p]=$k;}
   if(isset($row['text'])){$m=cloudCleanModel($row['text']);if($m!=='')$c['text'][$p]=$m;}
   if(isset($row['image'])&&isset(CLOUD_DEFAULT_IMAGE[$p])){$m=cloudCleanModel($row['image']);if($m!=='')$c['image'][$p]=$m;}
   if(isset($row['video'])&&isset(CLOUD_DEFAULT_VIDEO[$p])){$m=cloudCleanModel($row['video']);if($m!=='')$c['video'][$p]=$m;}
  }
  if($e=mediaApply($raw,$in))return ['error'=>$e];
  $c['media']=$raw['media']??[];
  $c['updated']=time();$c['by']=$email;
  aiWrite('cloud.json',$c);
  return ['ok'=>true];
 });
}

// ---------------------------------------------------------------- HTTP
function cloudHttp(string $method,string $url,array $headers,?string $body=null,int $timeout=CLOUD_TIMEOUT,bool $follow=false):array{
 if(!function_exists('curl_init'))return [0,null,'Sunucuda cURL yok.'];
 $ch=curl_init($url);
 curl_setopt_array($ch,[CURLOPT_CUSTOMREQUEST=>$method,CURLOPT_RETURNTRANSFER=>true,CURLOPT_HTTPHEADER=>$headers,CURLOPT_TIMEOUT=>$timeout,CURLOPT_CONNECTTIMEOUT=>15,CURLOPT_FOLLOWLOCATION=>$follow,CURLOPT_MAXREDIRS=>3,CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,CURLOPT_REDIR_PROTOCOLS=>CURLPROTO_HTTPS]);
 if($body!==null)curl_setopt($ch,CURLOPT_POSTFIELDS,$body);
 $raw=curl_exec($ch);$code=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);$err=curl_error($ch);curl_close($ch);
 if($raw===false)return [0,null,$err?:'Bağlantı kurulamadı.'];
 $j=json_decode((string)$raw,true);
 return [$code,is_array($j)?$j:null,(string)$raw];
}
function cloudErr(string $p,int $code,?array $j,string $raw):string{
 $msg=(string)($j['error']['message']??$j['error']['type']??$j['message']??'');
 if($msg==='')$msg=mb_substr(trim(strip_tags($raw)),0,200,'UTF-8');
 $name=CLOUD_LABELS[$p]??$p;
 if($code===400&&preg_match('/api[ _-]?key/i',$msg))return "$name: API anahtarı geçersiz. ".mb_substr($msg,0,160,'UTF-8');
 if($code===401||$code===403)return "$name: API anahtarı reddedildi ($code). Ayarlardan anahtarı kontrol edin. ".mb_substr($msg,0,160,'UTF-8');
 if($code===429)return "$name: kota / kredi sınırı veya hız sınırı (429). Abonelik kredisinin API hesabına bağlandığını kontrol edin. ".mb_substr($msg,0,160,'UTF-8');
 if($code===404)return "$name: model bulunamadı (404). Ayarlardan “Modelleri getir” ile güncel bir model seçin. ".mb_substr($msg,0,160,'UTF-8');
 if($code===0)return "$name: bağlantı hatası — ".$msg;
 return "$name ($code): ".mb_substr($msg,0,300,'UTF-8');
}
function cloudKeyHeaders(string $p,string $key,string $type='application/json'):array{
 $h=['Content-Type: '.$type];
 if($p==='anthropic'){$h[]='x-api-key: '.$key;$h[]='anthropic-version: 2023-06-01';}
 elseif($p==='openai')$h[]='Authorization: Bearer '.$key;
 else $h[]='x-goog-api-key: '.$key;
 return $h;
}

// ---------------------------------------------------------------- modeller
function cloudListModels(string $p,?string $key=null):array{
 $key=$key??cloudCfg()['keys'][$p];if($key==='')return ['error'=>'Önce API anahtarını kaydedin.'];
 $url=['anthropic'=>'https://api.anthropic.com/v1/models?limit=100','openai'=>'https://api.openai.com/v1/models','gemini'=>'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200'][$p];
 [$code,$j,$raw]=cloudHttp('GET',$url,cloudKeyHeaders($p,$key),null,30);
 if($code<200||$code>=300||!$j)return ['error'=>cloudErr($p,$code,$j,$raw)];
 $text=[];$image=[];$video=[];
 if($p==='gemini'){
  foreach((array)($j['models']??[])as$m){$id=preg_replace('#^models/#','',(string)($m['name']??''));if(!cloudCleanModel($id))continue;$methods=(array)($m['supportedGenerationMethods']??[]);if(preg_match('/^veo/i',$id)||in_array('predictLongRunning',$methods,true)){$video[]=$id;continue;}if(!in_array('generateContent',$methods,true))continue;if(preg_match('/embed|aqa|tts|live|robotics|computer|veo|imagen/i',$id))continue;if(str_contains($id,'image'))$image[]=$id;else $text[]=$id;}
 }else{
  foreach((array)($j['data']??[])as$m){$id=(string)($m['id']??'');if(!cloudCleanModel($id))continue;
   if($p==='openai'){
    if(preg_match('/^(gpt-image|chatgpt-image)/',$id))$image[]=$id;
    elseif(preg_match('/^(gpt-|o\d|chatgpt-)/',$id)&&!preg_match('/audio|realtime|transcribe|tts|embedding|search|moderation|instruct|cyber|codex|live/i',$id))$text[]=$id;
   }else $text[]=$id;
  }
 }
 rsort($text);rsort($image);rsort($video);
 return ['text'=>array_values(array_unique($text)),'image'=>array_values(array_unique($image)),'video'=>array_values(array_unique($video))];
}

// ---------------------------------------------------------------- metin
// $messages: [['role'=>'user'|'assistant','content'=>string],...]
function cloudText(string $p,array $messages,string $system='',int $maxTokens=8000,bool $web=false):array{
 $c=cloudCfg();$key=$c['keys'][$p]??'';$model=$c['text'][$p]??'';
 if($key==='')return ['error'=>(CLOUD_LABELS[$p]??$p).' API anahtarı ayarlı değil.'];
 if($p==='anthropic'){
  $body=['model'=>$model,'max_tokens'=>$maxTokens,'messages'=>$messages];if($system!=='')$body['system']=$system;
  [$code,$j,$raw]=cloudHttp('POST','https://api.anthropic.com/v1/messages',cloudKeyHeaders($p,$key),json_encode($body,JSON_UNESCAPED_UNICODE));
  if($code!==200||!$j)return ['error'=>cloudErr($p,$code,$j,$raw)];
  $t='';foreach((array)($j['content']??[])as$b)if(($b['type']??'')==='text')$t.=(string)$b['text'];
  aiUsageAdd('anthropic',0,(int)($j['usage']['input_tokens']??0),(int)($j['usage']['output_tokens']??0),false);
  return $t!==''?['text'=>$t,'model'=>$model]:['error'=>'Claude boş yanıt döndürdü ('.($j['stop_reason']??'?').').'];
 }
 if($p==='openai'){
  $input=[];foreach($messages as$m)$input[]=['role'=>$m['role'],'content'=>$m['content']];
  $body=['model'=>$model,'input'=>$input,'max_output_tokens'=>$maxTokens];if($system!=='')$body['instructions']=$system;
  [$code,$j,$raw]=cloudHttp('POST','https://api.openai.com/v1/responses',cloudKeyHeaders($p,$key),json_encode($body,JSON_UNESCAPED_UNICODE));
  if($code!==200||!$j)return ['error'=>cloudErr($p,$code,$j,$raw)];
  $t=(string)($j['output_text']??'');
  if($t==='')foreach((array)($j['output']??[])as$o)if(($o['type']??'')==='message')foreach((array)($o['content']??[])as$b)if(in_array($b['type']??'',['output_text','text'],true))$t.=(string)($b['text']??'');
  return $t!==''?['text'=>$t,'model'=>$model]:['error'=>'ChatGPT boş yanıt döndürdü ('.($j['status']??'?').').'];
 }
 $contents=[];foreach($messages as$m)$contents[]=['role'=>$m['role']==='assistant'?'model':'user','parts'=>[['text'=>$m['content']]]];
 $body=['contents'=>$contents,'generationConfig'=>['maxOutputTokens'=>$maxTokens]];
 if($web)$body['tools']=[['google_search'=>new stdClass()]];
 if($system!=='')$body['systemInstruction']=['parts'=>[['text'=>$system]]];
 [$code,$j,$raw]=cloudHttp('POST','https://generativelanguage.googleapis.com/v1beta/models/'.rawurlencode($model).':generateContent',cloudKeyHeaders($p,$key),json_encode($body,JSON_UNESCAPED_UNICODE));
 if($code!==200||!$j)return ['error'=>cloudErr($p,$code,$j,$raw)];
 $t='';foreach((array)($j['candidates'][0]['content']['parts']??[])as$part)if(isset($part['text'])&&empty($part['thought']))$t.=(string)$part['text'];
 if($t!==''&&$web){
  $src=[];foreach((array)($j['candidates'][0]['groundingMetadata']['groundingChunks']??[])as$ch){$u=(string)($ch['web']['uri']??'');$ti=(string)($ch['web']['title']??'');if($u!==''&&count($src)<6)$src[$u]=$ti?:$u;}
  if($src){$t.="\n\nKaynaklar (Google Arama):";foreach($src as$u=>$ti)$t.="\n- [$ti]($u)";}
 }
 aiUsageAdd('gemini',0,(int)($j['usageMetadata']['promptTokenCount']??0),(int)($j['usageMetadata']['candidatesTokenCount']??0),false);
 return $t!==''?['text'=>$t,'model'=>$model]:['error'=>'Gemini boş yanıt döndürdü ('.($j['candidates'][0]['finishReason']??$j['promptFeedback']['blockReason']??'?').').'];
}

// ---------------------------------------------------------------- görsel
const CLOUD_STYLE=[
 'photo'=>'photorealistic photograph, natural skin texture, true-to-life detail and color',
 'product'=>'professional commercial product photography, clean studio set, controlled reflections, crisp detail',
 'poster'=>'bold graphic poster design, strong layout and hierarchy, striking color',
 'portrait'=>'professional portrait photography, flattering light, tack-sharp eyes, natural skin',
 'cinematic'=>'cinematic film still, anamorphic lens character, dramatic motivated lighting, professional color grade',
 'illustration'=>'richly detailed digital illustration',
 'flat'=>'flat vector illustration, clean geometric shapes, limited harmonious palette',
 'render3d'=>'high-end 3D render, physically based materials, global illumination, studio quality',
 'anime'=>'anime illustration, clean line art, cel shading, expressive eyes',
 'cartoon'=>'cartoon style, expressive characters, bold clean outlines, playful colors',
 'watercolor'=>'watercolor painting, soft washes, visible paper texture',
];
const CLOUD_PHOTO=[
 'shot'=>['portrait'=>'close-up portrait framing','medium'=>'medium shot (waist up)','full'=>'full-body shot','environmental'=>'wide environmental shot','macro'=>'macro close-up','top_down'=>'top-down flat lay','high_angle'=>'high camera angle','low_angle'=>'low camera angle'],
 'lens'=>['24mm'=>'24mm wide lens','35mm'=>'35mm lens','50mm'=>'50mm lens','85mm'=>'85mm portrait lens with shallow depth of field','105mm'=>'105mm macro lens','135mm'=>'135mm telephoto compression'],
 'lighting'=>['studio_softbox'=>'soft studio softbox lighting','golden_hour'=>'warm golden hour sunlight','window_light'=>'soft window light','rembrandt'=>'Rembrandt lighting','high_key'=>'bright high-key lighting','low_key'=>'moody low-key lighting','neon_rim'=>'neon rim light','candlelight'=>'warm candlelight','overcast'=>'soft overcast daylight'],
 'film'=>['portra400'=>'Kodak Portra 400 film look','cinestill800t'=>'CineStill 800T film look with halation','fuji400h'=>'Fujifilm 400H film look','hasselblad'=>'Hasselblad medium format look','leica'=>'Leica rangefinder look','tri_x'=>'Kodak Tri-X black and white film'],
];
function cloudImagePrompt(string $mode,string $prompt,array $o):string{
 $lead=[
  't2i'=>'Create an image.',
  'likeness'=>'Create a new image of the exact person(s) shown in the reference photo(s). Preserve facial identity precisely — face shape, eyes, nose, mouth, skin tone, hairline, age and distinctive marks — so the result is clearly recognizable as the same person. Natural, believable expression and anatomy.',
  'montage'=>'Combine the people and objects from the reference images into one coherent, realistic composite. Match lighting direction, color temperature, perspective, scale and shadows so it looks like a single photograph. Keep every person\'s facial identity unchanged.',
  'edit'=>'Edit the reference image according to the instruction. Change only what is asked; keep identity, composition, colors and everything else identical.',
  'cast'=>'Use the reference images exactly as mapped below. Each listed person must keep the precise facial identity of their own reference photo(s) — face shape, eyes, nose, mouth, skin tone, hairline, age and distinctive marks — so every person is clearly recognizable. Never swap or blend identities between people. Natural, believable expressions, anatomy and lighting.',
  'upscale'=>'Reproduce this exact image at higher resolution with finer, sharper, cleaner detail. Do not change content, composition, faces, text or colors.',
 ][$mode]??'Create an image.';
 $parts=[$lead];
 if($prompt!=='')$parts[]=($mode==='edit'?'Instruction: ':'Description: ').$prompt;
 $style=CLOUD_STYLE[$o['style']??'']??'';if($style!==''&&$mode!=='upscale'&&$mode!=='edit')$parts[]='Style: '.$style.'.';
 $dir=[];foreach(CLOUD_PHOTO as$k=>$map){$v=$o[$k]??'';if($v!==''&&isset($map[$v]))$dir[]=$map[$v];}
 if($dir&&$mode!=='upscale')$parts[]='Camera and light: '.implode(', ',$dir).'.';
 $era=(string)($o['era']??'modern');if($era!==''&&$era!=='modern'&&$mode!=='upscale')$parts[]='Period: '.$era.' era setting, wardrobe and image character.';
 if(($o['detail']??'')!=='')$parts[]='Additional notes: '.$o['detail'];
 if(($o['feedback']??'')!=='')$parts[]='This is a corrected version. Fix these problems from the previous attempt: '.$o['feedback'];
 if($mode!=='upscale')$parts[]='High detail, professional quality, no watermark, no added text unless requested.';
 return implode("\n",$parts);
}
function cloudAspect(int $w,int $h):string{
 $r=$w/max(1,$h);$best='1:1';$d=9;
 foreach(['1:1','2:3','3:2','3:4','4:3','4:5','5:4','9:16','16:9','21:9']as$a){[$x,$y]=array_map('intval',explode(':',$a));$e=abs(log($r/($x/$y)));if($e<$d){$d=$e;$best=$a;}}
 return $best;
}
function cloudDataUri(string $uri):?array{if(!preg_match('#^data:(image/(?:png|jpeg|webp));base64,(.+)$#s',$uri,$m))return null;return ['mime'=>$m[1],'data'=>$m[2]];}
function cloudOpenAISize(int $w,int $h,string $q):string{
 $target=['draft'=>1048576,'high'=>2359296,'ultra'=>8294400][$q]??2359296;
 $r=$w/max(1,$h);$r=max(1/3,min(3,$r));
 $W=sqrt($target*$r);$H=$W/$r;
 $s=min(1,3840/max($W,$H));$W*=$s;$H*=$s;
 $W=max(16,(int)floor($W/16)*16);$H=max(16,(int)floor($H/16)*16);
 return $W.'x'.$H;
}
function cloudOpenAIClassic(int $w,int $h):string{$r=$w/max(1,$h);return $r>1.2?'1536x1024':($r<0.83?'1024x1536':'1024x1024');}
function cloudMultipart(array $fields,array $files,string &$type):string{
 $b='----studio'.bin2hex(random_bytes(12));$type='multipart/form-data; boundary='.$b;$out='';
 foreach($fields as$k=>$v)$out.="--$b\r\nContent-Disposition: form-data; name=\"$k\"\r\n\r\n$v\r\n";
 foreach($files as$i=>$f){$ext=$f['mime']==='image/png'?'png':($f['mime']==='image/webp'?'webp':'jpg');$out.="--$b\r\nContent-Disposition: form-data; name=\"image[]\"; filename=\"ref$i.$ext\"\r\nContent-Type: {$f['mime']}\r\n\r\n".base64_decode($f['data'])."\r\n";}
 return $out."--$b--\r\n";
}
// Döner: ['image'=>dataURI,'width'=>..,'height'=>..,'model'=>..] veya ['error'=>..]
function cloudImage(string $p,string $mode,string $prompt,array $refs,int $w,int $h,string $quality,array $opts):array{
 $c=cloudCfg();$key=$c['keys'][$p]??'';$model=$c['image'][$p]??'';
 if($key===''||$model==='')return ['error'=>(CLOUD_LABELS[$p]??$p).' görsel üretimi için API anahtarı ayarlı değil.'];
 $text=cloudImagePrompt($mode,$prompt,$opts);
 $imgs=[];foreach($refs as$r){$d=cloudDataUri($r);if($d)$imgs[]=$d;}
 if($p==='gemini'){
  $parts=[['text'=>$text]];foreach($imgs as$d)$parts[]=['inline_data'=>['mime_type'=>$d['mime'],'data'=>$d['data']]];
  $size=['draft'=>'1K','high'=>'2K','ultra'=>'4K'][$quality]??'2K';
  if($mode==='upscale')$size='4K';
  $body=['contents'=>[['role'=>'user','parts'=>$parts]],'generationConfig'=>['responseModalities'=>['TEXT','IMAGE'],'imageConfig'=>['aspectRatio'=>cloudAspect($w,$h),'imageSize'=>$size]]];
  [$code,$j,$raw]=cloudHttp('POST','https://generativelanguage.googleapis.com/v1beta/models/'.rawurlencode($model).':generateContent',cloudKeyHeaders($p,$key),json_encode($body,JSON_UNESCAPED_UNICODE));
  if($code!==200||!$j)return ['error'=>cloudErr($p,$code,$j,$raw)];
  $note='';
  foreach((array)($j['candidates'][0]['content']['parts']??[])as$part){
   $inl=$part['inlineData']??$part['inline_data']??null;
   if(is_array($inl)&&!empty($inl['data'])&&empty($part['thought']))return cloudImageResult('data:'.($inl['mimeType']??$inl['mime_type']??'image/png').';base64,'.$inl['data'],$model);
   if(isset($part['text'])&&empty($part['thought']))$note.=(string)$part['text'];
  }
  $why=(string)($j['candidates'][0]['finishReason']??$j['promptFeedback']['blockReason']??'');
  return ['error'=>'Gemini görsel döndürmedi'.($why?" ($why)":'').($note?': '.mb_substr(trim($note),0,240,'UTF-8'):'.')];
 }
 // OpenAI GPT Image
 $q=['draft'=>'medium','high'=>'high','ultra'=>'high'][$quality]??'high';
 $size=$mode==='upscale'?cloudOpenAISize($w,$h,'ultra'):cloudOpenAISize($w,$h,$quality);
 $try=function(string $size)use($imgs,$model,$text,$q,$key,$p){
  if($imgs){
   $type='';$body=cloudMultipart(['model'=>$model,'prompt'=>$text,'size'=>$size,'quality'=>$q,'n'=>'1','moderation'=>'low'],$imgs,$type);
   return cloudHttp('POST','https://api.openai.com/v1/images/edits',cloudKeyHeaders($p,$key,$type),$body);
  }
  return cloudHttp('POST','https://api.openai.com/v1/images/generations',cloudKeyHeaders($p,$key),json_encode(['model'=>$model,'prompt'=>$text,'size'=>$size,'quality'=>$q,'n'=>1,'moderation'=>'low'],JSON_UNESCAPED_UNICODE));
 };
 [$code,$j,$raw]=$try($size);
 if($code===400&&is_array($j)&&preg_match('/size|resolution|dimension/i',(string)($j['error']['message']??''))){[$code,$j,$raw]=$try(cloudOpenAIClassic($w,$h));}
 if($code!==200||!$j)return ['error'=>cloudErr($p,$code,$j,$raw)];
 $b64=(string)($j['data'][0]['b64_json']??'');
 if($b64==='')return ['error'=>'ChatGPT görsel döndürmedi.'];
 return cloudImageResult('data:image/'.(($j['output_format']??'png')==='jpeg'?'jpeg':(($j['output_format']??'png')==='webp'?'webp':'png')).';base64,'.$b64,$model);
}
function cloudImageResult(string $uri,string $model):array{
 $w=0;$h=0;$bin=base64_decode(substr($uri,strpos($uri,',')+1),true);
 if($bin!==false){$s=@getimagesizefromstring($bin);if($s){$w=(int)$s[0];$h=(int)$s[1];}}
 return ['image'=>$uri,'width'=>$w,'height'=>$h,'model'=>$model];
}

// ---------------------------------------------------------------- video (Veo, Gemini API)
// İlk kare + (isteğe bağlı) son kare ile interpolasyon. Uzun süreli işlem: başlat → işlem adını yokla → videoyu indir.
function cloudVideo(string $prompt,string $start,string $end,string $aspect,int $sec,callable $alive):array{
 $c=cloudCfg();$key=$c['keys']['gemini']??'';$model=$c['video']['gemini']??'';
 if($key===''||$model==='')return ['error'=>'Veo için Gemini API anahtarı ayarlı değil.'];
 $inst=['prompt'=>$prompt!==''?$prompt:'Smooth, natural, cinematic motion.'];
 if($a=cloudDataUri($start))$inst['image']=['bytesBase64Encoded'=>$a['data'],'mimeType'=>$a['mime']];
 if($b=cloudDataUri($end))$inst['lastFrame']=['bytesBase64Encoded'=>$b['data'],'mimeType'=>$b['mime']];
 $params=['aspectRatio'=>in_array($aspect,['16:9','9:16'],true)?$aspect:'16:9','durationSeconds'=>in_array($sec,[4,6,8],true)?$sec:8];
 [$code,$j,$raw]=cloudHttp('POST','https://generativelanguage.googleapis.com/v1beta/models/'.rawurlencode($model).':predictLongRunning',cloudKeyHeaders('gemini',$key),json_encode(['instances'=>[$inst],'parameters'=>$params]),60);
 if($code!==200||!$j||empty($j['name']))return ['error'=>cloudErr('gemini',$code,$j,$raw)];
 $name=(string)$j['name'];$t0=time();
 while(time()-$t0<CLOUD_VIDEO_TIMEOUT){
  sleep(8);
  if(!$alive())return ['error'=>'İptal edildi.','cancelled'=>true];
  [$code,$j,$raw]=cloudHttp('GET','https://generativelanguage.googleapis.com/v1beta/'.$name,cloudKeyHeaders('gemini',$key),null,30);
  if($code!==200||!$j)continue;
  if(empty($j['done']))continue;
  if(!empty($j['error']))return ['error'=>'Veo: '.mb_substr((string)($j['error']['message']??'hata'),0,300,'UTF-8')];
  $s=$j['response']['generateVideoResponse']['generatedSamples'][0]['video']??($j['response']['videos'][0]??null);
  $why=$j['response']['generateVideoResponse']['raiMediaFilteredReasons'][0]??'';
  if(!is_array($s))return ['error'=>'Veo video döndürmedi'.($why?': '.$why:'.')];
  if(!empty($s['bytesBase64Encoded']))return ['video'=>'data:video/mp4;base64,'.$s['bytesBase64Encoded'],'model'=>$model];
  $uri=(string)($s['uri']??'');if($uri==='')return ['error'=>'Veo video adresi döndürmedi.'];
  [$code,,$bin]=cloudHttp('GET',$uri,['x-goog-api-key: '.$key],null,180,true);
  if($code!==200||$bin==='')return ['error'=>"Veo videosu indirilemedi ($code)."];
  return ['video'=>'data:video/mp4;base64,'.base64_encode($bin),'model'=>$model];
 }
 return ['error'=>'Veo zaman aşımı; daha kısa süre deneyin.'];
}

// ---------------------------------------------------------------- iş akışı
// İşi "running" olarak kaydeder (ajan almaz), yanıtı hemen gönderir, sonra çalıştırır.
function cloudWav(string $pcm,int $rate=24000):string{
 $len=strlen($pcm);
 return 'RIFF'.pack('V',36+$len).'WAVEfmt '.pack('VvvVVvv',16,1,1,$rate,$rate*2,2,16).'data'.pack('V',$len).$pcm;
}
function cloudSpeech(string $p,string $text,string $voice,string $style):array{
 $c=cloudCfg();$key=$c['keys'][$p]??'';
 if($key===''||!isset(CLOUD_TTS_VOICES[$p]))return ['error'=>(CLOUD_LABELS[$p]??$p).' seslendirmesi için API anahtarı ayarlı değil.'];
 if(!in_array($voice,CLOUD_TTS_VOICES[$p],true))$voice=CLOUD_TTS_VOICES[$p][0];
 $style=trim(preg_replace('/[^\p{L}\p{N} ,.\-]+/u','',$style));$style=mb_substr($style,0,80,'UTF-8');
 $last='';
 foreach(CLOUD_TTS_MODELS[$p] as $model){
  if($p==='gemini'){
   $prompt='Say in natural, fluent Turkish with correct Turkish pronunciation'.($style!==''?', in a '.$style.' tone':'').': '.$text;
   $body=['contents'=>[['parts'=>[['text'=>$prompt]]]],'generationConfig'=>['responseModalities'=>['AUDIO'],'speechConfig'=>['voiceConfig'=>['prebuiltVoiceConfig'=>['voiceName'=>$voice]]]]];
   [$code,$j,$raw]=cloudHttp('POST','https://generativelanguage.googleapis.com/v1beta/models/'.rawurlencode($model).':generateContent',cloudKeyHeaders($p,$key),json_encode($body,JSON_UNESCAPED_UNICODE));
   if($code===404||($code===400&&preg_match('/model/i',(string)($j['error']['message']??'')))){$last=cloudErr($p,$code,$j,$raw);continue;}
   if($code!==200||!$j)return ['error'=>cloudErr($p,$code,$j,$raw)];
   foreach((array)($j['candidates'][0]['content']['parts']??[])as$part){
    $inl=$part['inlineData']??$part['inline_data']??null;
    if(is_array($inl)&&!empty($inl['data'])){
     $mime=(string)($inl['mimeType']??$inl['mime_type']??'');$rate=preg_match('/rate=(\d{4,6})/',$mime,$m)?(int)$m[1]:24000;
     $pcm=base64_decode((string)$inl['data'],true);if($pcm===false||$pcm==='')continue;
     $wav=stripos($mime,'wav')!==false?$pcm:cloudWav($pcm,$rate);
     return ['audio'=>'data:audio/wav;base64,'.base64_encode($wav),'ext'=>'wav','label'=>'Gemini · '.$model.' · '.$voice];
    }
   }
   return ['error'=>'Gemini ses döndürmedi'.(($w=(string)($j['candidates'][0]['finishReason']??''))?" ($w)":'').'.'];
  }
  $body=['model'=>$model,'voice'=>$voice,'input'=>$text,'response_format'=>'mp3','instructions'=>'Konuşma dili Türkçe. Doğal, akıcı, anlaşılır ve doğru Türkçe telaffuzla oku'.($style!==''?'; ton: '.$style:'').'.'];
  [$code,$j,$raw]=cloudHttp('POST','https://api.openai.com/v1/audio/speech',cloudKeyHeaders($p,$key),json_encode($body,JSON_UNESCAPED_UNICODE));
  if($code!==200||$raw==='')return ['error'=>cloudErr($p,$code,$j,$raw)];
  return ['audio'=>'data:audio/mpeg;base64,'.base64_encode($raw),'ext'=>'mp3','label'=>'ChatGPT · '.$model.' · '.$voice];
 }
 return ['error'=>$last?:'Bulut seslendirme modeli bulunamadı.'];
}

function cloudRate(string $email):?string{
 $now=time();$rate=aiRead('rate.json');$k=hash('sha256',$email);
 $rows=array_values(array_filter($rate[$k]??[],fn($t)=>$t>$now-AI_RATE_WINDOW));
 if(count($rows)>=AI_RATE_MAX)return 'Çok fazla istek. Birkaç dakika sonra tekrar deneyin.';
 $rows[]=$now;$rate[$k]=$rows;aiWrite('rate.json',$rate);return null;
}
function cloudStart(string $email,string $type,array $extra=[]):array{
 return aiLock(function()use($email,$type,$extra){
  aiHousekeeping();
  if($e=cloudRate($email))return ['error'=>$e,'status'=>429];
  $now=time();
  $job=['id'=>bin2hex(random_bytes(16)),'email'=>$email,'type'=>$type,'cloud'=>true,'status'=>'running','text'=>'','error'=>'','cancel'=>false,'created'=>$now,'updated'=>$now]+$extra;
  aiSaveJob($job);
  // Kullanım defteri: sohbet → sağlayıcı (cloud:anthropic → anthropic), diğerleri → motor adı.
  $uk=(string)($extra['engine']??'');if($uk===''&&isset($extra['model']))$uk=preg_replace('/^cloud:/','',(string)$extra['model']);if($uk==='')$uk=$type;aiUsageRaw($uk);
  return ['id'=>$job['id']];
 });
}
function cloudAlive(string $id):bool{
 return (bool)aiLock(function()use($id){$j=aiJob($id);if(!$j||$j['status']!=='running')return false;aiSaveJob($j);return true;});
}
function cloudFinish(string $id,?string $text,?string $error):void{
 aiLock(function()use($id,$text,$error){
  $j=aiJob($id);if(!$j||$j['status']!=='running')return; // iptal edildiyse dokunma
  if($error!==null){$j['status']='error';$j['error']=$error;}else{$j['status']='done';$j['text']=(string)$text;}
  aiSaveJob($j);
 });
}
// Yanıtı (iş kimliği) tarayıcıya gönderip bağlantıyı kapatır; PHP çalışmaya devam eder.
function cloudDetach(array $payload,int $limit=CLOUD_TIMEOUT+60):void{
 ignore_user_abort(true);@set_time_limit($limit);
 $json=json_encode($payload,JSON_UNESCAPED_UNICODE);
 http_response_code(200);header('Content-Type: application/json; charset=utf-8');header('Content-Length: '.strlen($json));header('Connection: close');
 echo $json;
 if(function_exists('fastcgi_finish_request')){fastcgi_finish_request();return;}
 if(function_exists('litespeed_finish_request')){litespeed_finish_request();return;}
 while(ob_get_level()>0)@ob_end_flush();@flush();
}

// ================================================================ Higgsfield & Magnific (medya API'leri)
// Higgsfield: api.higgsfield.ai, "Authorization: Key ID:SECRET", ayrı dolar bakiyesi (abonelik kredisi kullanılmaz).
// Görseller önce Higgsfield'ın kendi depolamasına yüklenir (geçici, imzalı adres), modele public_url verilir.
// Magnific (eski Freepik API): api.magnific.com, "x-magnific-api-key"; Creative / Precision büyütme.
const MEDIA_PROVIDERS=['higgsfield','magnific'];
const MEDIA_LABELS=['higgsfield'=>'Higgsfield','magnific'=>'Magnific'];
const HF_DEFAULTS=['video'=>'kling-video/v3.0/pro/image-to-video','image'=>'alibaba/qwen-image-3/edit','t2i'=>'alibaba/qwen-image-3/text-to-image'];
const HF_BASE='https://api.higgsfield.ai/';
const MG_BASE='https://api.magnific.com/v1/ai/';

function mediaCfg():array{
 $c=aiRead('cloud.json');$m=is_array($c['media']??null)?$c['media']:[];
 $hf=is_array($m['higgsfield']??null)?$m['higgsfield']:[];$mg=is_array($m['magnific']??null)?$m['magnific']:[];
 $out=['higgsfield'=>['key'=>is_string($hf['key']??null)?$hf['key']:''],'magnific'=>['key'=>is_string($mg['key']??null)?$mg['key']:'','mode'=>in_array($mg['mode']??'',['creative','precision'],true)?$mg['mode']:'creative']];
 foreach(HF_DEFAULTS as$k=>$d)$out['higgsfield'][$k]=cloudCleanModel($hf[$k]??'')?:$d;
 return $out;
}
function mediaHas(string $p):bool{return in_array($p,MEDIA_PROVIDERS,true)&&mediaCfg()[$p]['key']!=='';}
function hfCleanKey(mixed $k):string{$k=is_string($k)?trim($k):'';return preg_match('/^[A-Za-z0-9_\-.]{8,200}:[A-Za-z0-9_\-.]{8,300}$/',$k)?$k:'';}
function mgCleanKey(mixed $k):string{$k=is_string($k)?trim($k):'';return preg_match('/^[A-Za-z0-9_\-.]{16,300}$/',$k)?$k:'';}
function mediaPublic():array{
 $c=mediaCfg();$out=['image'=>[],'video'=>[],'upscale'=>[]];
 if($c['higgsfield']['key']!==''){$out['image'][]=['id'=>'higgsfield','label'=>'Higgsfield','model'=>$c['higgsfield']['image']];$out['video'][]=['id'=>'higgsfield','label'=>'Higgsfield','model'=>$c['higgsfield']['video']];}
 if($c['magnific']['key']!=='')$out['upscale'][]=['id'=>'magnific','label'=>'Magnific','model'=>$c['magnific']['mode']];
 return $out;
}
function mediaAdminView():array{
 $c=mediaCfg();
 return ['higgsfield'=>['set'=>$c['higgsfield']['key']!=='','mask'=>cloudMask(explode(':',$c['higgsfield']['key'])[0]??''),'video'=>$c['higgsfield']['video'],'image'=>$c['higgsfield']['image'],'t2i'=>$c['higgsfield']['t2i'],'defaults'=>HF_DEFAULTS],
  'magnific'=>['set'=>$c['magnific']['key']!=='','mask'=>cloudMask($c['magnific']['key']),'mode'=>$c['magnific']['mode']]];
}
// cloudSave'in kilidi içinde çağrılır; $c cloud.json'ın ham hâlidir.
function mediaApply(array &$c,array $in):?string{
 $m=is_array($c['media']??null)?$c['media']:[];
 $hf=is_array($in['higgsfield']??null)?$in['higgsfield']:null;
 if($hf){
  $row=is_array($m['higgsfield']??null)?$m['higgsfield']:[];
  if(!empty($hf['clear']))$row['key']='';
  elseif(trim((string)($hf['key']??''))!==''){$k=hfCleanKey($hf['key']);if($k==='')return 'Higgsfield anahtarı “KEY_ID:KEY_SECRET” biçiminde olmalı.';$row['key']=$k;}
  foreach(array_keys(HF_DEFAULTS)as$f)if(isset($hf[$f])){$v=cloudCleanModel($hf[$f]);if($v!=='')$row[$f]=$v;}
  $m['higgsfield']=$row;
 }
 $mg=is_array($in['magnific']??null)?$in['magnific']:null;
 if($mg){
  $row=is_array($m['magnific']??null)?$m['magnific']:[];
  if(!empty($mg['clear']))$row['key']='';
  elseif(trim((string)($mg['key']??''))!==''){$k=mgCleanKey($mg['key']);if($k==='')return 'Magnific API anahtarı geçersiz görünüyor.';$row['key']=$k;}
  if(isset($mg['mode'])&&in_array($mg['mode'],['creative','precision'],true))$row['mode']=$mg['mode'];
  $m['magnific']=$row;
 }
 $c['media']=$m;return null;
}
function mediaErr(string $p,int $code,?array $j,string $raw):string{
 $msg=(string)($j['detail'][0]['msg']??(is_string($j['detail']??null)?$j['detail']:'')??'');
 if($msg==='')$msg=(string)($j['message']??$j['error']??'');
 if($msg===''&&isset($j['invalid_params'][0]))$msg=json_encode($j['invalid_params'][0],JSON_UNESCAPED_UNICODE);
 if($msg==='')$msg=mb_substr(trim(strip_tags($raw)),0,200,'UTF-8');
 $n=MEDIA_LABELS[$p]??$p;
 if($code===401||$code===403)return "$n: API anahtarı reddedildi ($code). Ayarlardan kontrol edin.";
 if($code===402)return "$n: API bakiyesi yetersiz (402). Hesabınıza kredi yükleyin.";
 if($code===429)return "$n: hız veya kredi sınırı (429). ".mb_substr($msg,0,160,'UTF-8');
 if($code===404)return "$n: model/uç nokta bulunamadı (404). Ayarlardaki model kimliğini kontrol edin.";
 if($code===0)return "$n: bağlantı hatası — $msg";
 return "$n ($code): ".mb_substr($msg,0,300,'UTF-8');
}
// Sağlayıcının döndürdüğü sonuç adresini indirir (yalnız https, yönlendirme en çok 3).
function mediaFetch(string $url,int $timeout=180):?string{
 if(!preg_match('#^https://#i',$url))return null;
 [$code,,$bin]=cloudHttp('GET',$url,[],null,$timeout,true);
 return $code===200&&$bin!==''?$bin:null;
}
// Çok büyük PNG sonuçları (16 MP büyütme ≈ 40 MB) tarayıcıya taşınabilir boyuta indirmek için yüksek kaliteli JPEG'e çevrilir.
function mediaShrink(string $bin):string{
 if(strlen($bin)<=12000000||!function_exists('imagecreatefromstring'))return $bin;
 @ini_set('memory_limit','768M');
 $im=@imagecreatefromstring($bin);if(!$im)return $bin;
 ob_start();imagejpeg($im,null,93);$jpg=(string)ob_get_clean();imagedestroy($im);
 return $jpg!==''&&strlen($jpg)<strlen($bin)?$jpg:$bin;
}
function mediaMime(string $bin,string $fallback='image/png'):string{
 if(str_starts_with($bin,"\x89PNG"))return 'image/png';
 if(str_starts_with($bin,"\xFF\xD8"))return 'image/jpeg';
 if(substr($bin,0,4)==='RIFF'&&substr($bin,8,4)==='WEBP')return 'image/webp';
 return $fallback;
}

// ---------------------------------------------------------------- Higgsfield
function hfHeaders():array{return ['Authorization: Key '.mediaCfg()['higgsfield']['key'],'Content-Type: application/json','Accept: application/json'];}
function hfUpload(string $uri):array{
 $d=cloudDataUri($uri);if(!$d)return ['error'=>'Görsel biçimi desteklenmiyor (PNG/JPEG/WEBP).'];
 [$code,$j,$raw]=cloudHttp('POST',HF_BASE.'files/generate-upload-url',hfHeaders(),json_encode(['content_type'=>$d['mime']]),30);
 if($code<200||$code>=300||empty($j['upload_url'])||empty($j['public_url']))return ['error'=>mediaErr('higgsfield',$code,$j,$raw)];
 $h=[];foreach((array)($j['upload_headers']??['Content-Type'=>$d['mime']])as$k=>$v)if(is_string($k)&&is_string($v)&&preg_match('/^[A-Za-z0-9-]{1,60}$/',$k))$h[]=$k.': '.str_replace(["\r","\n"],'',$v);
 [$code2,,$raw2]=cloudHttp('PUT',(string)$j['upload_url'],$h,base64_decode($d['data']),120);
 if($code2<200||$code2>=300)return ['error'=>"Higgsfield: görsel yüklenemedi ($code2)."];
 return ['url'=>(string)$j['public_url']];
}
// Gönder → yokla → sonuç. $alive false dönerse işi iptal eder.
function hfRun(string $endpoint,array $args,callable $alive,int $limit):array{
 if(!preg_match('#^[a-z0-9][a-z0-9._/-]{2,100}$#i',$endpoint)||str_contains($endpoint,'..'))return ['error'=>'Higgsfield model kimliği geçersiz.'];
 [$code,$j,$raw]=cloudHttp('POST',HF_BASE.$endpoint,array_merge(hfHeaders(),['Idempotency-Key: '.bin2hex(random_bytes(16))]),json_encode($args,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES),60);
 if($code<200||$code>=300||empty($j['request_id']))return ['error'=>mediaErr('higgsfield',$code,$j,$raw)];
 $rid=(string)$j['request_id'];if(!preg_match('/^[A-Za-z0-9-]{8,80}$/',$rid))return ['error'=>'Higgsfield geçersiz istek kimliği döndürdü.'];
 $t0=time();
 while(time()-$t0<$limit){
  sleep(5);
  if(!$alive()){cloudHttp('POST',HF_BASE.'requests/'.$rid.'/cancel',hfHeaders(),'',15);return ['error'=>'İptal edildi.','cancelled'=>true];}
  [$code,$j]=cloudHttp('GET',HF_BASE.'requests/'.$rid.'/status',hfHeaders(),null,30);
  if($code!==200||!$j)continue;
  $s=(string)($j['status']??'');
  if($s==='completed')return $j;
  if($s==='nsfw')return ['error'=>'Higgsfield içerik denetimi isteği reddetti (kredi iade edilir).'];
  if($s==='failed'||$s==='canceled')return ['error'=>'Higgsfield üretimi başarısız oldu'.(isset($j['error'])?': '.mb_substr(is_string($j['error'])?$j['error']:json_encode($j['error']),0,200,'UTF-8'):'.')];
 }
 return ['error'=>'Higgsfield zaman aşımı.'];
}
function hfPickAspect(int $w,int $h,array $allowed):string{
 $r=$w/max(1,$h);$best=$allowed[0];$d=9;
 foreach($allowed as$a){[$x,$y]=array_map('intval',explode(':',$a));if(!$x||!$y)continue;$e=abs(log($r/($x/$y)));if($e<$d){$d=$e;$best=$a;}}
 return $best;
}
function hfImage(string $mode,string $prompt,array $refs,int $w,int $h,string $quality,array $opts,callable $alive):array{
 $c=mediaCfg()['higgsfield'];
 $text=cloudImagePrompt($mode,$prompt,$opts);
 $urls=[];foreach(array_slice($refs,0,3)as$r){$u=hfUpload($r);if(isset($u['error']))return $u;$urls[]=$u['url'];}
 $ar=hfPickAspect($w,$h,['1:1','2:3','3:2','3:4','4:3','9:16','16:9','21:9']);
 $model=$urls?$c['image']:$c['t2i'];
 $args=['prompt'=>mb_substr($text,0,2000,'UTF-8'),'aspect_ratio'=>$ar,'resolution'=>$quality==='draft'?'1k':'2k'];
 if($urls)$args['image_urls']=$urls;
 $r=hfRun($model,$args,$alive,CLOUD_TIMEOUT);
 if(isset($r['error']))return $r;
 $url=(string)($r['images'][0]['url']??'');if($url==='')return ['error'=>'Higgsfield görsel döndürmedi.'];
 $bin=mediaFetch($url);if($bin===null)return ['error'=>'Higgsfield görseli indirilemedi.'];
 return cloudImageResult('data:'.mediaMime($bin).';base64,'.base64_encode($bin),$model);
}
function hfVideo(string $prompt,string $start,string $end,string $aspect,int $sec,callable $alive):array{
 $model=mediaCfg()['higgsfield']['video'];
 if($start===''&&$end==='')return ['error'=>'Higgsfield videosu için başlangıç karesi gerekli.'];
 $a=hfUpload($start);if(isset($a['error']))return $a;
 $args=['prompt'=>$prompt!==''?mb_substr($prompt,0,2000,'UTF-8'):'Smooth, natural, cinematic motion.','image_url'=>$a['url'],'duration'=>$sec];
 $m=strtolower($model);
 if($end!==''){$b=hfUpload($end);if(isset($b['error']))return $b;
  if(str_contains($m,'kling-video/v3'))$args['last_image_url']=$b['url'];
  elseif(str_contains($m,'first-last-frame')){$args['first_frame_url']=$a['url'];$args['last_frame_url']=$b['url'];unset($args['image_url']);}
  else $args['end_image_url']=$b['url'];
 }
 if(str_contains($m,'kling-video')){$args['sound']='off';$args['duration']=max(3,min(15,$sec));}
 if(str_contains($m,'seedance')){$args['generate_audio']=false;$args['resolution']='1080p';$args['duration']=max(4,min(15,$sec));}
 $r=hfRun($model,$args,$alive,CLOUD_VIDEO_TIMEOUT);
 if(isset($r['error']))return $r;
 $url=(string)($r['video']['url']??'');if($url==='')return ['error'=>'Higgsfield video döndürmedi.'];
 $bin=mediaFetch($url,300);if($bin===null)return ['error'=>'Higgsfield videosu indirilemedi.'];
 return ['video'=>'data:video/mp4;base64,'.base64_encode($bin),'model'=>$model];
}

// ---------------------------------------------------------------- Magnific büyütme
// Creative: ayrıntı ekleyerek büyütür (portrede "soft_portraits"). Precision: sadık, ekleme yapmadan netleştirir.
// Çıktı en fazla 25,3 MP olabildiği için ölçek (2x/4x) görsele göre seçilir.
function mgUpscale(string $uri,int $w,int $h,string $prompt,array $o,callable $alive):array{
 $c=mediaCfg()['magnific'];$d=cloudDataUri($uri);if(!$d)return ['error'=>'Görsel biçimi desteklenmiyor.'];
 if($w<=0||$h<=0){$s=@getimagesizefromstring(base64_decode($d['data']));$w=(int)($s[0]??1024);$h=(int)($s[1]??1024);}
 $mode=in_array($o['mode']??'',['creative','precision'],true)?$o['mode']:$c['mode'];
 $px=$w*$h;$scale=$px*16<=25300000?'4x':($px*4<=25300000?'2x':'');
 if($scale==='')return ['error'=>'Görsel Magnific için zaten çok büyük (çıktı 25 MP sınırını aşar).'];
 $hdr=['x-magnific-api-key: '.$c['key'],'Content-Type: application/json','Accept: application/json'];
 if($mode==='precision'){$path='image-upscaler-precision';$body=['image'=>$d['data'],'sharpen'=>40,'smart_grain'=>6,'ultra_detail'=>30];}
 else{
  $portrait=!empty($o['portrait']);
  $path='image-upscaler';
  $body=['image'=>$d['data'],'scale_factor'=>$scale,'optimized_for'=>$portrait?'soft_portraits':'standard','creativity'=>$portrait?-2:0,'hdr'=>0,'resemblance'=>$portrait?4:2,'fractality'=>0,'engine'=>'automatic'];
  if($prompt!=='')$body['prompt']=mb_substr($prompt,0,1000,'UTF-8');
 }
 [$code,$j,$raw]=cloudHttp('POST',MG_BASE.$path,$hdr,json_encode($body,JSON_UNESCAPED_SLASHES),120);
 if($code<200||$code>=300||empty($j['data']['task_id']))return ['error'=>mediaErr('magnific',$code,$j,$raw)];
 $tid=(string)$j['data']['task_id'];if(!preg_match('/^[A-Za-z0-9-]{8,80}$/',$tid))return ['error'=>'Magnific geçersiz görev kimliği döndürdü.'];
 $t0=time();
 while(time()-$t0<CLOUD_VIDEO_TIMEOUT){
  sleep(5);
  if(!$alive())return ['error'=>'İptal edildi.','cancelled'=>true];
  [$code,$j]=cloudHttp('GET',MG_BASE.$path.'/'.$tid,$hdr,null,30);
  if($code!==200||!$j)continue;
  $s=(string)($j['data']['status']??'');
  if($s==='FAILED')return ['error'=>'Magnific büyütme başarısız oldu.'];
  if($s==='COMPLETED'){
   $url=(string)($j['data']['generated'][0]??'');if($url==='')return ['error'=>'Magnific sonuç döndürmedi.'];
   $bin=mediaFetch($url,300);if($bin===null)return ['error'=>'Magnific sonucu indirilemedi.'];
   $bin=mediaShrink($bin);
   return cloudImageResult('data:'.mediaMime($bin).';base64,'.base64_encode($bin),'Magnific '.($mode==='precision'?'Precision':'Creative '.$scale));
  }
 }
 return ['error'=>'Magnific zaman aşımı.'];
}

// ================================================================ Bulut medya arşivi
// Bulut motorlarının (Gemini, ChatGPT, Higgsfield, Magnific, Veo) sonuçları tarayıcı kapanınca kaybolmasın diye
// hosting'de kullanıcıya özel klasörde (.studio-state/ai/media/<e-posta özeti>) saklanır; yalnız oturum açmış
// sahibine, ai-api.php üzerinden sunulur. Kota aşılırsa en eski dosyalar silinir.
const CM_MAX_BYTES=4294967296; // 4 GB / kullanıcı
const CM_MAX_FILES=1500;
const CM_NAME='/^bulut-\d{8}-\d{6}-[a-f0-9]{8}\.(png|jpg|webp|mp4)$/';
function cmDir(string $email):string{$d=aiDir().'/media/'.substr(hash('sha256',strtolower(trim($email))),0,24);if(!is_dir($d))mkdir($d,0700,true);return $d;}
function cmStore(string $email,string $uri,array $meta=[]):string{
 if(!preg_match('#^data:(image/(?:png|jpeg|webp)|video/mp4);base64,#',$uri,$m))return '';
 $bin=base64_decode(substr($uri,strlen($m[0])),true);if($bin===false||$bin==='')return '';
 $ext=['image/png'=>'png','image/jpeg'=>'jpg','image/webp'=>'webp','video/mp4'=>'mp4'][$m[1]];
 $dir=cmDir($email);$name='bulut-'.date('Ymd-His').'-'.bin2hex(random_bytes(4)).'.'.$ext;
 if(@file_put_contents($dir.'/'.$name,$bin,LOCK_EX)===false)return '';
 @chmod($dir.'/'.$name,0600);
 $meta=array_intersect_key($meta,array_flip(['prompt','mode','engine','engine_label','width','height','quality','style','duration','aspect']));
 @file_put_contents($dir.'/'.$name.'.json',json_encode($meta+['time'=>time()],JSON_UNESCAPED_UNICODE));
 if($ext!=='mp4'&&function_exists('imagecreatefromstring')){
  @ini_set('memory_limit','768M');
  $im=@imagecreatefromstring($bin);
  if($im){$w=imagesx($im);$h=imagesy($im);$k=min(1,360/max($w,$h));$tw=max(1,(int)round($w*$k));$th=max(1,(int)round($h*$k));
   $t=imagecreatetruecolor($tw,$th);imagefill($t,0,0,imagecolorallocate($t,18,20,26));imagecopyresampled($t,$im,0,0,0,0,$tw,$th,$w,$h);
   @imagejpeg($t,$dir.'/'.$name.'.thumb.jpg',78);imagedestroy($t);imagedestroy($im);}
 }
 cmTrim($dir);
 return $name;
}
function cmFiles(string $dir):array{
 $out=[];foreach(glob($dir.'/bulut-*')?:[] as$p){$n=basename($p);if(!preg_match(CM_NAME,$n))continue;$out[$n]=['path'=>$p,'size'=>(int)@filesize($p),'mtime'=>(int)@filemtime($p)];}
 uasort($out,fn($a,$b)=>$b['mtime']<=>$a['mtime']);return $out;
}
function cmTrim(string $dir):void{
 $files=cmFiles($dir);$total=0;$i=0;
 foreach($files as$n=>$f){$total+=$f['size'];$i++;if($total>CM_MAX_BYTES||$i>CM_MAX_FILES){@unlink($f['path']);@unlink($f['path'].'.json');@unlink($f['path'].'.thumb.jpg');}}
}
function cmList(string $email,int $limit=400):array{
 $out=[];foreach(array_slice(cmFiles(cmDir($email)),0,$limit,true)as$n=>$f){
  $meta=json_decode((string)@file_get_contents($f['path'].'.json'),true);
  $isImg=!str_ends_with($n,'.mp4');
  $out[]=['name'=>$n,'cloud'=>true,'type'=>$isImg?'image':'video','size'=>$f['size'],'mtime'=>$f['mtime'],'modified'=>date('d.m.Y H:i',$f['mtime']),
   'thumb'=>$isImg?'/ai-api.php?route=cloud-file&thumb=1&name='.rawurlencode($n).'&v='.$f['mtime']:'','meta'=>is_array($meta)?$meta:null];
 }
 return $out;
}
function cmServe(string $email,string $name,bool $thumb,bool $dl):never{
 if(!preg_match(CM_NAME,$name)){http_response_code(404);exit;}
 $p=cmDir($email).'/'.$name;if($thumb&&is_file($p.'.thumb.jpg'))$p.='.thumb.jpg';
 if(!is_file($p)){http_response_code(404);exit;}
 $ext=strtolower(pathinfo($p,PATHINFO_EXTENSION));
 $mime=['png'=>'image/png','jpg'=>'image/jpeg','webp'=>'image/webp','mp4'=>'video/mp4'][$ext]??'application/octet-stream';
 header_remove('Cache-Control');header('Cache-Control: private, max-age=86400');header('Content-Type: '.$mime);header('Content-Length: '.filesize($p));
 header("Content-Security-Policy: default-src 'none'; sandbox");
 header('Content-Disposition: '.($dl?'attachment':'inline').'; filename="'.$name.'"');
 readfile($p);exit;
}
function cmDelete(string $email,array $names):int{
 $dir=cmDir($email);$n=0;
 foreach(array_slice($names,0,500)as$name){if(!is_string($name)||!preg_match(CM_NAME,$name))continue;$p=$dir.'/'.$name;if(is_file($p)&&@unlink($p)){$n++;@unlink($p.'.json');@unlink($p.'.thumb.jpg');}}
 return $n;
}
