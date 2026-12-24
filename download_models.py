import urllib.request, os, sys, time

models = [
    ("ponyDiffusionV6XL_v6StartWithThisOne.safetensors", "https://huggingface.co/LyliaEngine/Pony_Diffusion_V6_XL/resolve/main/ponyDiffusionV6XL_v6StartWithThisOne.safetensors"),
    ("Illustrious-XL-v1.1.safetensors", "https://huggingface.co/OnomaAIResearch/Illustrious-XL-v1.1/resolve/main/Illustrious-XL-v1.1.safetensors"),
    ("ponyRealism_v22MainVAE.safetensors", "https://huggingface.co/TheImposterImposters/PonyRealism-v2.2MainVAE/resolve/main/ponyRealism_v22MainVAE.safetensors"),
    ("bigLove_xl3.safetensors", "https://huggingface.co/Sentinel7/sdxl/resolve/main/897413/1744439/bigLove_xl3.safetensors"),
    ("chroma-unlocked-v50.safetensors", "https://huggingface.co/lodestones/Chroma/resolve/main/chroma-unlocked-v50.safetensors")
]

dest_dir = "/Volumes/StudioAI/AI/ComfyUI/models/checkpoints"

for fn, url in models:
    dest_path = os.path.join(dest_dir, fn)
    if os.path.exists(dest_path) and os.path.getsize(dest_path) > 1000000000:
        print(f"Already exists: {fn} ({os.path.getsize(dest_path)} bytes)")
        continue
    part_path = dest_path + ".part"
    print(f"\nStarting download: {fn} from {url}")
    t0 = time.time()
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=30) as resp, open(part_path, 'wb') as out_f:
            total = int(resp.headers.get('Content-Length') or 0)
            downloaded = 0
            last_p = -1
            while True:
                chunk = resp.read(1024 * 1024 * 4) # 4MB
                if not chunk:
                    break
                out_f.write(chunk)
                downloaded += len(chunk)
                if total > 0:
                    pct = int(downloaded / total * 100)
                    if pct != last_p and pct % 10 == 0:
                        last_p = pct
                        mb = downloaded / 1048576
                        speed = mb / max(0.1, time.time() - t0)
                        print(f"  {fn}: {pct}% ({mb:.1f} MB / {total/1048576:.1f} MB) - {speed:.1f} MB/s")
        os.rename(part_path, dest_path)
        print(f"✓ Completed: {fn} ({os.path.getsize(dest_path)} bytes) in {time.time()-t0:.1f}s")
    except Exception as e:
        print(f"✗ Failed {fn}: {e}")
        if os.path.exists(part_path):
            os.remove(part_path)

print("\nAll downloads finished!")
