"""Accent/separator tolerant search with bounded background traversal."""
import unicodedata,re,difflib,time,threading,os,subprocess,json
import local_tools
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
INDEX={};LOCK=threading.RLock();POOL=ThreadPoolExecutor(max_workers=2)
def normalize(s):return ''.join(c for c in unicodedata.normalize('NFKD',s.casefold().replace('ı','i')) if c.isalnum())
def score(name,query):
    q=normalize(query);n=normalize(name)
    if not q:return 0
    if q==n:return 1
    if n.startswith(q):return .97
    if q in n:return .93
    tokens=[normalize(t) for t in re.split(r'[\s_.-]+',query) if normalize(t)]
    if len(tokens)>1 and all(t in n for t in tokens):return .88
    if len(q)<3:return 0
    ratio=difflib.SequenceMatcher(None,q,normalize(Path(name).stem)).ratio()
    return ratio*.8 if ratio>=.62 else 0
def ensure(source,root):
    import server
    key=(source,root)
    with LOCK:
        old=INDEX.get(key)
        if old and (old['status']=='indexing' or time.time()-old['time']<300):return old
        state={'entries':[],'status':'indexing','time':time.time(),'source':source,'errors':0,'limited':False};INDEX[key]=state
    def work():
        queue=[root];start=time.monotonic();seen=set()
        try:
            while queue:
                if state.get('cancelled'):break
                if len(state['entries'])>=50000 or time.monotonic()-start>90:state['limited']=True;break
                rel=queue.pop(0)
                if rel in seen:continue
                seen.add(rel)
                if rel.count('/')>32:state['limited']=True;continue
                try:
                    s,p=server.target({'source':[str(source)],'path':[rel]})
                    if s['type']=='rclone':
                        server.credentials.activate();proc=subprocess.run(['rclone','lsjson',str(p)],capture_output=True,timeout=20,creationflags=local_tools.NO_WINDOW)
                        if proc.returncode:raise ValueError('Uzak klasör okunamadı')
                        children=[(e['Name'],e['IsDir']) for e in json.loads(proc.stdout)]
                    else:
                        with os.scandir(p) as entries:children=[(e.name,e.is_dir(follow_symlinks=False)) for e in entries if not e.is_symlink()]
                    for name,isdir in children:
                        if name in ('.StudioDrive-Versions','.StudioDrive-Trash','.cache','$RECYCLE.BIN','System Volume Information'):continue
                        path=(rel+'/' if rel else '')+name
                        state['entries'].append({'name':name,'path':path,'source':source,'dir':isdir})
                        if isdir:queue.append(path)
                        if len(state['entries'])>=50000:state['limited']=True;break
                except Exception:state['errors']+=1
            state['status']='partial' if state['limited'] or state['errors'] else 'done'
        except Exception:state['status']='partial';state['errors']+=1
    POOL.submit(work);return state
def search(q,source=None,root='',priority_source=None,priority_root=''):
    import server
    if len(q.strip())<2:return {'results':[],'states':[]}
    allsources=server.sources()
    ids=[source] if source is not None else [i for i,s in enumerate(allsources) if s['type']=='local']
    pairs=[(i,root if source is not None else '') for i in ids]
    if priority_source is not None and priority_source in ids:
        pair=(priority_source,priority_root)
        if pair in pairs:pairs.remove(pair)
        pairs.insert(0,pair)
    states=[ensure(i,r) for i,r in pairs]
    rows=[];seen=set()
    if source is None:
        for i in ids:
            rank=score(allsources[i]['name'],q)
            if rank>=.49:rows.append({'name':allsources[i]['name'],'path':'','source':i,'dir':True,'score':round(rank,3),'similar':rank<.88,'tier':0})
    for state in states:
        for e in list(state['entries']):
            key=(e['source'],e['path'])
            if key in seen:continue
            seen.add(key)
            rank=score(e['name'],q)
            near=priority_source==e['source'] and (not priority_root or e['path'].startswith(priority_root+'/'))
            if rank>=.49:rows.append({**e,'score':round(rank,3),'similar':rank<.88,'tier':0 if near else 1})
    rows.sort(key=lambda e:(e['tier'],-e['score'],e['name'].casefold()))
    return {'results':rows[:100],'count':len(rows),'states':[{k:v for k,v in s.items() if k!='entries'}|{'indexed':len(s['entries'])} for s in states]}
def invalidate(sources):
    with LOCK:
        for key,state in list(INDEX.items()):
            if key[0] in sources:state['cancelled']=True;INDEX.pop(key,None)
