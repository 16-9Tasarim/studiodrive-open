import urllib.request, urllib.parse, json, time, os, sys

COMFY_URL = 'http://127.0.0.1:8188'

def comfy_req(endpoint, data=None):
    url = COMFY_URL + endpoint
    req = urllib.request.Request(url)
    if data is not None:
        req.data = json.dumps(data).encode('utf-8')
        req.headers['Content-Type'] = 'application/json'
    with urllib.request.urlopen(req, timeout=120) as resp:
        return json.loads(resp.read().decode('utf-8'))

def comfy_free():
    try:
        req = urllib.request.Request(COMFY_URL + '/free', data=json.dumps({"unload_models": True, "free_memory": True}).encode(), headers={'Content-Type':'application/json'})
        urllib.request.urlopen(req, timeout=10)
    except Exception as e:
        print("Free err:", e)

def wait_job(prompt_id):
    start = time.time()
    while time.time() - start < 400:
        h = comfy_req(f'/history/{prompt_id}')
        if prompt_id in h:
            entry = h[prompt_id]
            status = entry.get('status', {})
            if status.get('status_str') == 'error':
                return False, status.get('messages')
            outputs = entry.get('outputs', {})
            for nid, out in outputs.items():
                if 'images' in out and len(out['images']) > 0:
                    return True, out['images'][0]['filename']
        time.sleep(3)
    return False, "Timeout"

prompt_base = (
    "A raw authentic 35mm photograph of a passionate heterosexual couple in a modern bedroom, "
    "1boy and 1girl, completely nude, explicit sexual intercourse, cowgirl position with the beautiful woman straddling the man, "
    "intimate physical penetration, intertwined bodies, lovers in deep passion, authentic natural anatomy, "
    "soft natural morning window light, realistic flesh tones, subtle skin pores, dry skin, natural texture, "
    "detailed beautiful faces, realistic natural hands, sharp focus, candid intimate moment, 8k documentary style photography"
)

# Common negative for anti-sweat, anti-distortion, anti-illustration
sdxl_hand_face_neg = (
    "sweat, sweaty, oily skin, greasy skin, shiny skin, wet skin, plastic skin, glossy, "
    "drawing, painting, illustration, anime, cartoon, sketch, 3d render, cgi, digital art, stylized, airbrushed, "
    "deformed hands, bad hands, mutated fingers, extra fingers, missing fingers, poorly drawn hands, "
    "deformed face, ugly face, asymmetric face, cross-eyed, deformed eyes, extra limbs, extra legs, extra arms, "
    "duplicate bodies, merged bodies, low quality, blurry, watermark, text, clothes, dressed"
)

def build_sdxl_workflow(ckpt_name, shift=None, steps=28, cfg=4.5, sampler='dpmpp_2m', scheduler='karras', prefix='Compare'):
    g = {
        '1': {'class_type': 'CheckpointLoaderSimple', 'inputs': {'ckpt_name': ckpt_name}},
        '2': {'class_type': 'CLIPTextEncode', 'inputs': {'text': prompt_base, 'clip': ['1', 1]}},
        '3': {'class_type': 'CLIPTextEncode', 'inputs': {'text': sdxl_hand_face_neg, 'clip': ['1', 1]}},
        '4': {'class_type': 'EmptyLatentImage', 'inputs': {'width': 1024, 'height': 1024, 'batch_size': 1}}
    }
    model_ref = ['1', 0]
    if shift is not None:
        g['1b'] = {'class_type': 'ModelSamplingSD3', 'inputs': {'model': model_ref, 'shift': shift}}
        model_ref = ['1b', 0]
    g['5'] = {'class_type': 'KSampler', 'inputs': {
        'model': model_ref, 'positive': ['2', 0], 'negative': ['3', 0], 'latent_image': ['4', 0],
        'seed': 424242, 'steps': steps, 'cfg': cfg, 'sampler_name': sampler, 'scheduler': scheduler, 'denoise': 1.0
    }}
    g['6'] = {'class_type': 'VAEDecode', 'inputs': {'samples': ['5', 0], 'vae': ['1', 2]}}
    g['7'] = {'class_type': 'SaveImage', 'inputs': {'filename_prefix': prefix, 'images': ['6', 0]}}
    return g

def build_flux_workflow(lora_name=None, prefix='Compare_Flux'):
    g = {
        '1': {'class_type': 'UNETLoader', 'inputs': {'unet_name': 'fluxedUpFluxNSFW_40DevFp8.safetensors', 'weight_dtype': 'default'}},
        '2': {'class_type': 'DualCLIPLoader', 'inputs': {'clip_name1': 't5xxl_fp8_e4m3fn.safetensors', 'clip_name2': 'clip_l.safetensors', 'type': 'flux'}},
        '3': {'class_type': 'VAELoader', 'inputs': {'vae_name': 'ae.safetensors'}},
        '4': {'class_type': 'EmptySD3LatentImage', 'inputs': {'width': 896, 'height': 896, 'batch_size': 1}}
    }
    unet_ref = ['1', 0]
    if lora_name:
        g['1b'] = {'class_type': 'LoraLoaderModelOnly', 'inputs': {'model': unet_ref, 'lora_name': lora_name, 'strength_model': 1.0}}
        unet_ref = ['1b', 0]
    g['5'] = {'class_type': 'CLIPTextEncode', 'inputs': {'text': prompt_base, 'clip': ['2', 0]}}
    g['6'] = {'class_type': 'FluxGuidance', 'inputs': {'conditioning': ['5', 0], 'guidance': 3.5}}
    g['7'] = {'class_type': 'CLIPTextEncode', 'inputs': {'text': 'bad quality, blurry, extra limbs, deformed, drawing, cartoon', 'clip': ['2', 0]}}
    g['8'] = {'class_type': 'KSampler', 'inputs': {
        'model': unet_ref, 'positive': ['6', 0], 'negative': ['7', 0], 'latent_image': ['4', 0],
        'seed': 424242, 'steps': 20, 'cfg': 1.0, 'sampler_name': 'euler', 'scheduler': 'simple', 'denoise': 1.0
    }}
    g['9'] = {'class_type': 'VAEDecode', 'inputs': {'samples': ['8', 0], 'vae': ['3', 0]}}
    g['10'] = {'class_type': 'SaveImage', 'inputs': {'filename_prefix': prefix, 'images': ['9', 0]}}
    return g

tests = [
    ("1_Lustify_Optimized", build_sdxl_workflow('lustifySDXLNSFWSFW_v20.safetensors', steps=30, cfg=4.5, sampler='dpmpp_2m', scheduler='karras', prefix='Compare_1_Lustify_Opt')),
    ("2_BigASP_PhotoOpt", build_sdxl_workflow('bigaspv25-20250716.safetensors', shift=3.0, steps=24, cfg=4.5, sampler='euler', scheduler='beta', prefix='Compare_2_BigASP_Opt')),
    ("3_RealVisXL_v5", build_sdxl_workflow('RealVisXL_V5.0.safetensors', steps=30, cfg=5.0, sampler='dpmpp_2m', scheduler='karras', prefix='Compare_3_RealVisXL')),
    ("4_FluxedUp", build_flux_workflow(prefix='Compare_4_FluxedUp')),
    ("5_Flux_Uncensored_v2", build_flux_workflow(lora_name='Flux-Uncensored-V2.safetensors', prefix='Compare_5_Flux_Uncensored'))
]

print("=== STARTING ENGINE BENCHMARK ===")
for name, graph in tests:
    print(f"\n--- Running: {name} ---")
    comfy_free()
    time.sleep(1)
    t0 = time.time()
    res = comfy_req('/prompt', {'prompt': graph})
    pid = res.get('prompt_id')
    print(f"Submitted {name} (prompt_id: {pid})")
    ok, out = wait_job(pid)
    elapsed = time.time() - t0
    if ok:
        print(f"✓ DONE: {name} -> {out} in {elapsed:.1f}s")
    else:
        print(f"✗ FAILED: {name} -> {out} in {elapsed:.1f}s")

print("\n=== BENCHMARK COMPLETED ===")
