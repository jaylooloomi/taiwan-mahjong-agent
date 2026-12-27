"""量「產生自我對戰資料」和「訓練」在這台機器的速度。只量速度，不更新權重、不存模型。

    python speed.py play  <Mortal 的 mortal 資料夾> <S42 權重> <對局紀錄資料夾> <幾副牌山>
    python speed.py read  <Mortal 的 mortal 資料夾> <對局紀錄資料夾>
    python speed.py step  <Mortal 的 mortal 資料夾> <S42 權重> <批次大小> <秒數>

play：Mortal 自己的對戰程式，四家都是 S42，一次平行打很多場（每副牌山 4 場）。
read：把對局紀錄讀成訓練樣本要多久（單執行緒），並核對每場有幾筆。
step：一次前向＋反向要多久（隨機輸入，沒有 optimizer，權重不會變）。

這個檔案是自己寫的（MIT）；執行時會載入 output/riichi-ext/ 裡的 Mortal（AGPL-3.0），它的程式碼不進 repo。
"""
import glob
import json
import os
import sys
import time


def nets(weights):
    import torch
    from model import DQN, Brain
    state = torch.load(weights, weights_only=True, map_location='cpu')
    brain, dqn = Brain(version=4, num_blocks=40, conv_channels=192), DQN(version=4)
    brain.load_state_dict(state['mortal'])
    dqn.load_state_dict(state['current_dqn'])
    return brain, dqn


def play(weights, folder, walls):
    import torch
    from engine import MortalEngine
    from libriichi.arena import OneVsThree
    torch.set_num_threads(os.cpu_count())
    brain, dqn = nets(weights)
    cells = [0, 0, 0.0]

    def engine(name):
        e = MortalEngine(brain.eval(), dqn.eval(), is_oracle=False, version=4, device=torch.device('cpu'), enable_amp=True, enable_quick_eval=True, enable_rule_based_agari_guard=True, name=name)
        inner = e.react_batch

        def count(obs, *rest):
            cells[0] += len(obs)
            cells[1] += 1
            begin = time.time()
            out = inner(obs, *rest)
            cells[2] += time.time() - begin
            return out
        e.react_batch = count
        return e

    os.makedirs(folder)  # 已經有就停，避免混到舊的紀錄
    arena = OneVsThree(disable_progress_bar=True, log_dir=folder)
    start = time.time()
    arena.py_vs_py(challenger=engine('a'), champion=engine('b'), seed_start=(0, 0x7472_6169_6e), seed_count=int(walls))
    sec, games = time.time() - start, int(walls) * 4
    files = glob.glob(f'{folder}/*.json.gz')
    return {'場數': games, '紀錄檔': len(files), '秒': round(sec, 1), '每小時場數': round(games / sec * 3600), '模型算了幾個局面': cells[0], '其中模型佔的秒數': round(cells[2], 1), '每批平均': round(cells[0] / cells[1], 1), '每場紀錄KB': round(sum(map(os.path.getsize, files)) / len(files) / 1024, 1)}


def read(folder):
    from libriichi.dataset import GameplayLoader
    files = sorted(glob.glob(f'{folder}/*.json.gz'))
    start, rows = time.time(), 0
    for i in range(0, len(files), 4):
        for file in GameplayLoader(version=4, oracle=False).load_gz_log_files(files[i:i + 4]):
            for game in file:
                rows += len(game.take_obs())
    sec = time.time() - start
    return {'場數': len(files), '筆數': rows, '每場筆數': round(rows / len(files), 1), '秒': round(sec, 1), '每秒筆數': round(rows / sec), 'RAYON_NUM_THREADS': os.environ.get('RAYON_NUM_THREADS')}


def step(weights, batch, seconds):
    import torch
    torch.set_num_threads(os.cpu_count())
    brain, dqn = nets(weights)
    brain.train()
    batch, x, mask = int(batch), torch.randn(int(batch), 1012, 34), torch.ones(int(batch), 46, dtype=torch.bool)

    def once():
        with torch.autocast('cpu', dtype=torch.bfloat16):
            q = dqn(brain(x), mask)
            loss = q.float().logsumexp(-1).mean()
        loss.backward()
        brain.zero_grad()
        dqn.zero_grad()
    from torch.utils.flop_counter import FlopCounterMode
    with FlopCounterMode(display=False) as f:
        once()
    n, start = 0, time.time()
    while time.time() - start < float(seconds):
        once()
        n += 1
    sec = time.time() - start
    return {'批次': batch, '次數': n, '每秒筆數': round(n * batch / sec, 1), '每筆前向加反向GFLOP': round(f.get_total_flops() / batch / 1e9, 2)}


if __name__ == '__main__':
    sys.path.insert(0, sys.argv[2])
    print(json.dumps({'test': sys.argv[1], **globals()[sys.argv[1]](*sys.argv[3:])}, ensure_ascii=False))
