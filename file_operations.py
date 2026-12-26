"""Queued folder/file operations; moves retain a recoverable source copy."""
import subprocess,uuid,shutil,time,os
from pathlib import Path
import features,local_tools
def exists(s,p):
    import server
    if s['type']=='local':return p.exists()
    server.credentials.activate();r=subprocess.run(['rclone','lsjson',str(p),'--stat'],capture_output=True,timeout=45,creationflags=local_tools.NO_WINDOW)
    if not r.returncode:return True
    if r.returncode in (3,4):return False
    raise ValueError('Hedef kontrol edilemedi: '+r.stderr.decode(errors='replace')[-250:])
def unique(source,parent,name):
    candidate=name;stem=Path(name).stem;suffix=Path(name).suffix
    for i in range(100):
        rel=(parent+'/' if parent else '')+candidate;s,p=features.destination(source,rel)
        if not exists(s,p):return rel,s,p
        candidate=f'{stem} (kopya{(" "+str(i+2)) if i else ""}){suffix}'
    raise ValueError('Çok fazla aynı adlı dosya var.')
def copy_one(origin,rel,source,parent,isdir,name=None):
    import server
    s,p=features.destination(origin,rel);name=features.safe_name(name or rel.rsplit('/',1)[-1]);dest,ds,dp=unique(source,parent,name)
    if s['type']=='local' and ds['type']=='local' and isdir and (dp.is_relative_to(p) or p.is_relative_to(dp)):raise ValueError('Klasör kendi içine kopyalanamaz.')
    if s['type']=='local' and ds['type']=='local':
        dp.parent.mkdir(parents=True,exist_ok=True)
        if isdir:
            def ignore(folder,names):return [n for n in names if (Path(folder)/n).is_symlink() or (Path(folder)/n).is_junction() or n in ('.StudioDrive-Trash','.StudioDrive-Versions')]
            shutil.copytree(p,dp,ignore=ignore)
        else:
            with p.open('rb') as inp,dp.open('xb') as out:shutil.copyfileobj(inp,out)
    else:
        args=['rclone','copy' if isdir else 'copyto',str(p),str(dp),'--immutable','--exclude','**/.StudioDrive-Trash/**','--exclude','**/.StudioDrive-Versions/**']
        if isdir:args+=['--create-empty-src-dirs']
        server.run(args)
    return dest
def trash_one(source,rel,isdir):
    import server,desktop_support
    if not rel.strip('/'):raise ValueError('Depolama kökü çıkarılamaz.')
    s,p=features.destination(source,rel);trash='.StudioDrive-Trash/'+uuid.uuid4().hex+'/'+rel;_,tp=features.destination(source,trash)
    if s['type']=='local':tp.parent.mkdir(parents=True,exist_ok=True);shutil.move(str(p),str(tp))
    else:server.run(['rclone','moveto',str(p),str(tp)])
    item={'id':uuid.uuid4().hex,'source':source,'sourcePath':s['path'],'path':rel,'trash':trash,'dir':isdir,'time':time.time()}
    with desktop_support.LOCK:
        rows=features.read('trash.json',[]);rows.append(item);features.save('trash.json',rows)
    return item
def operate(d):
    kind=d['operation'];items=d.get('items',[])
    if kind not in ('copy','move','trash','rename') or not items or len(items)>1000:raise ValueError('Geçersiz dosya işlemi.')
    destsource=int(d.get('source',0));parent=d.get('path','').strip('/')
    if kind in ('copy','move'):features.destination(destsource,parent)
    for item in items:
        source=int(item['source']);rel=item['path'].replace('\\','/').strip('/');features.destination(source,rel)
        if not rel:raise ValueError('Depolama kökünde işlem yapılamaz.')
        item['path']=rel;item['source']=source
        if kind in ('copy','move') and source==destsource and bool(item.get('dir')) and (parent==rel or parent.startswith(rel+'/')):raise ValueError('Klasör kendi altına taşınamaz/kopyalanamaz.')
    # Do not duplicate nested selections.
    items=[x for x in items if not any(y is not x and y['source']==x['source'] and y.get('dir') and x['path'].startswith(y['path']+'/') for y in items)]
    def work(j):
        import server
        errors=[];j['completed']=0
        for item in items:
            source=item['source'];rel=item['path'];isdir=bool(item.get('dir'))
            try:
                if kind=='trash':trash_one(source,rel,isdir)
                elif kind=='rename':
                    name=features.safe_name(d['name']);folder=rel.rsplit('/',1)[0] if '/' in rel else '';new=(folder+'/' if folder else '')+name
                    s,p=features.destination(source,rel);_,dp=features.destination(source,new)
                    if rel==new:continue
                    if exists(s,dp):raise ValueError('Aynı isimde bir öğe var.')
                    if s['type']=='local':p.rename(dp)
                    else:server.run(['rclone','moveto',str(p),str(dp)])
                else:
                    if kind=='move' and source==destsource and (rel.rsplit('/',1)[0] if '/' in rel else '')==parent:continue
                    copy_one(source,rel,destsource,parent,isdir)
                    if kind=='move':trash_one(source,rel,isdir)
                j['completed']+=1
            except Exception as e:errors.append(rel+': '+str(e))
        import search_support
        search_support.invalidate({x['source'] for x in items}|{destsource})
        if errors:raise ValueError('; '.join(errors)[:700])
    return features.queue({'copy':'Kopyala','move':'Taşı','trash':'Çöp kutusuna taşı','rename':'Yeniden adlandır'}[kind]+' · '+str(len(items))+' öğe',work)
