import json,struct,sys,math,torch,numpy as np
from transformers import AutoModelForSequenceClassification
from tokenizers import Tokenizer
import os; S=os.environ['JUDGE_DIR']  # holds judge.*/a.safetensors and found.dlXf/ (training base + tokenizer.json)
def st(p):
    b=open(p,'rb').read(); n=struct.unpack('<Q',b[:8])[0]; h=json.loads(b[8:8+n]); m=h.pop('__metadata__',{})
    return m,{k:torch.from_numpy(np.frombuffer(b[8+n+v['data_offsets'][0]:8+n+v['data_offsets'][1]],'<f4').reshape(v['shape']).copy()) for k,v in h.items()}
import glob
meta,T=st(glob.glob(S+'/judge.*/a.safetensors')[0])
m=AutoModelForSequenceClassification.from_pretrained(S+'/found.dlXf',dtype=torch.float32).eval()
sc=float(meta['alpha'])/int(meta['rank']); n=0
for i,l in enumerate(m.deberta.encoder.layer):
    sa=l.attention.self
    for t,lin in (('query',sa.query_proj),('key',sa.key_proj),('value',sa.value_proj),('out',l.attention.output.dense)):
        k=f'lora.{i}.attn.{t}.'
        if k+'A' in T: lin.weight.data+=(T[k+'A']@T[k+'B']).T*sc; n+=1
m.classifier.weight.data=T['head.weight'].T.contiguous(); m.classifier.bias.data=T['head.bias']
tok=Tokenizer.from_file(S+'/found.dlXf/tokenizer.json'); tok.enable_truncation(512); tok.no_padding()
def score(q,ref,a):
    text=f"### Task:\n{q[:400]}\n\n### Reference:\n{ref[:700]}\n\n### Answer:\n{a}"
    ids=torch.tensor([tok.encode(text).ids])
    with torch.no_grad(): lg=m(input_ids=ids,attention_mask=torch.ones_like(ids)).logits[0]
    return float(lg[1]-lg[0]), ids.shape[1]
