# Reads script.json aloud with Kokoro, an open voice model (Apache 2.0) that runs on this computer.
#   voice.py <folder> [voice]     leaves <voice>-<line>.wav and <voice>.json: how long each line is, and when each word starts
import json, os, sys, warnings; warnings.filterwarnings('ignore')
import numpy as np, soundfile as sf
from kokoro import KPipeline
folder, voice = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'af_heart'
read, out = KPipeline(lang_code='b' if voice[0] == 'b' else 'a', repo_id='hexgrad/Kokoro-82M'), []
for key, text in json.load(open(os.path.join(os.path.dirname(__file__), 'script.json'))):
    part, = read(text, voice=voice, speed=1.0); a = part.audio.numpy()
    loud = np.flatnonzero(np.abs(a) > .01); s, e = max(0, loud[0] - 480), min(len(a), loud[-1] + 2400)
    sf.write(os.path.join(folder, f'{voice}-{key}.wav'), a[s:e], 24000)
    out.append(dict(key=key, long=round(float((e - s) / 24000), 3), words=[[t.text, round(float(t.start_ts - s / 24000), 3)] for t in part.tokens if t.start_ts is not None]))
json.dump(out, open(os.path.join(folder, f'{voice}.json'), 'w'))
