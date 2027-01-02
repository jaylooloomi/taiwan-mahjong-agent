"""Local Mahjong Soul video -> sampled table reports. No audio or network access."""
import argparse
import json
import struct
import subprocess as sp
from datetime import datetime
from pathlib import Path

import cv2 as cv
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / 'output/majsoul/2027-01-01T16-19-23.852Z/2027-01-01T16-23-32.954Z.png'
W, H = 929, 523


class Locator:
    def __init__(self):
        ref = cv.imdecode(np.fromfile(REF, dtype=np.uint8), cv.IMREAD_GRAYSCALE)
        self.panel = ref[444:556, 385:544]
        self.box = None

    def locate(self, image, refresh):
        gray = cv.cvtColor(image, cv.COLOR_BGR2GRAY)
        h, w = gray.shape
        best = (0, None)
        scales = [1, .875, .9, .8, .75, .7, .65, .6, .55, .5]
        if self.box:
            scales.insert(0, self.box[2] / W)
        for ratio in dict.fromkeys(scales):
            width = round(ratio * W)
            height = round(width * H / W)
            if width > w or height > h:
                continue
            # Search only where the centre panel of a complete viewport could lie.
            tw, th = round(159 * ratio), round(112 * ratio)
            x, y = round(385 * ratio), round(150 * ratio)
            tpl = cv.resize(self.panel, (tw, th), interpolation=cv.INTER_AREA)
            roi = gray[y-3:y+th+h-height+4, x-3:x+tw+w-width+4]
            _, score, _, pos = cv.minMaxLoc(cv.matchTemplate(roi, tpl, cv.TM_CCOEFF_NORMED))
            if score > best[0]:
                best = (score, (max(0, min(w-width, pos[0]-3)),
                                max(0, min(h-height, pos[1]-3)), width, height))
            if score >= .46 or not refresh:
                break
        self.box = best[1] if best[0] >= .36 else None
        return self.box, best[0]


def process(args):
    path = args.video.resolve(strict=True)
    if not path.is_file():
        raise ValueError('需要本機影片檔')
    info = json.loads(sp.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height,duration,codec_name', '-of', 'json', str(path)]))['streams'][0]
    out = ROOT / 'output/majsoul-video' / (path.stem + '-' + datetime.now().strftime('%Y%m%d-%H%M%S-%f'))
    out.mkdir(parents=True)
    print(out, flush=True)
    iw, ih = info['width'], info['height']
    filters = []
    if args.crop:
        x, y, cw, ch = args.crop
        if min(x, y) < 0 or min(cw, ch) < 1 or x+cw > iw or y+ch > ih:
            raise ValueError('裁切範圍超出原始影片')
        filters.append(f'crop={cw}:{ch}:{x}:{y}:exact=1')
        iw, ih = cw, ch
    w = W
    h = round(ih * W / iw)
    if h < H:
        h, w = H, round(iw * H / ih)
    if w*h > 3000000:
        raise ValueError('影片長寬比超出範圍')
    cmd = ['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-ss', str(args.start), '-noautorotate',
           '-i', str(path), '-map', '0:v:0', '-an', '-sn']
    if args.seconds:
        cmd += ['-t', str(args.seconds)]
    filters.extend([f'fps={args.fps}:round=up', f'scale={w}:{h}:flags=area'])
    cmd += ['-vf', ','.join(filters), '-pix_fmt', 'bgr24', '-f', 'rawvideo', '-']
    locator = Locator()
    count = located = 0
    with sp.Popen(cmd, stdout=sp.PIPE) as decoder, sp.Popen(
            ['node', 'scripts/table-majsoul.js', str(out), '--video'], cwd=ROOT, stdin=sp.PIPE) as reader:
        try:
            while True:
                raw = decoder.stdout.read(w*h*3)
                if not raw:
                    break
                frame = np.frombuffer(raw, dtype=np.uint8).reshape(h, w, 3)
                box, score = locator.locate(frame, locator.box is not None or count % args.fps == 0)
                ms = round(1000 * (args.start + count / args.fps))
                reader.stdin.write(struct.pack('<IIf', ms, int(bool(box)), score))
                if box:
                    x, y, bw, bh = box
                    crop = cv.resize(frame[y:y+bh, x:x+bw], (W, H), interpolation=cv.INTER_CUBIC)
                    reader.stdin.write(cv.cvtColor(crop, cv.COLOR_BGR2RGBA).tobytes())
                    located += 1
                count += 1
            if decoder.wait() or not count:
                raise RuntimeError('影片解碼失敗或區間沒有畫面')
            reader.stdin.close()
            if reader.wait():
                raise RuntimeError('辨識程序失敗')
        finally:
            if decoder.poll() is None:
                decoder.kill()
            if reader.poll() is None:
                reader.kill()
    manifest = dict(video=path.name, stream=info, fps=args.fps, start=args.start, seconds=args.seconds, crop=args.crop,
                    samples=count, located=located, skipped=count-located)
    (out/'video.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf8')
    print(manifest)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('video', type=Path)
    parser.add_argument('--fps', type=int, choices=[1, 2, 3, 4], default=2)
    parser.add_argument('--start', type=float, default=0)
    parser.add_argument('--seconds', type=float)
    parser.add_argument('--crop', type=int, nargs=4, metavar=('X','Y','WIDTH','HEIGHT'))
    args = parser.parse_args()
    if args.start < 0 or args.seconds is not None and args.seconds <= 0:
        parser.error('時間範圍錯誤')
    process(args)
