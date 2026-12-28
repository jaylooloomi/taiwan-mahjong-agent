"""把權重匯出成 model.onnx。

用法：python scripts/riichi-lab/export-model.py 權重檔 輸出檔
需要 torch、onnx、onnxscript。輸入 obs [batch,1012,34]、mask [batch,46]；輸出 q [batch,46]，不能選的動作是 -inf。
"""
import sys
from pathlib import Path

import onnx
import torch
from torch import nn

ROWS, COLUMNS, ACTIONS = 1012, 34, 46
WIDTH, BLOCKS, SQUEEZED, TAIL, FEATURES = 192, 40, 12, 32, 1024


def conv(inputs, outputs, bias=False):
    return nn.Conv1d(inputs, outputs, 3, padding=1, bias=bias)


def norm():
    return nn.BatchNorm1d(WIDTH, eps=1e-3)


class Block(nn.Module):
    """兩次「正規化 → Mish → 卷積」，乘上每個通道的倍率，再加回輸入。"""

    def __init__(self):
        super().__init__()
        self.norm1, self.conv1 = norm(), conv(WIDTH, WIDTH)
        self.norm2, self.conv2 = norm(), conv(WIDTH, WIDTH)
        self.squeeze, self.expand = nn.Linear(WIDTH, SQUEEZED), nn.Linear(SQUEEZED, WIDTH)
        self.mish = nn.Mish()

    def score(self, x):
        return self.expand(self.mish(self.squeeze(x)))

    def forward(self, x):
        y = self.conv1(self.mish(self.norm1(x)))
        y = self.conv2(self.mish(self.norm2(y)))
        gate = torch.sigmoid(self.score(y.mean(dim=2)) + self.score(y.amax(dim=2)))
        return x + y * gate.unsqueeze(2)


class PolicyNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.entry = conv(ROWS, WIDTH)
        self.blocks = nn.ModuleList(Block() for _ in range(BLOCKS))
        self.exit_norm, self.exit_conv = norm(), conv(WIDTH, TAIL, bias=True)
        self.dense = nn.Linear(TAIL * COLUMNS, FEATURES)
        self.head = nn.Linear(FEATURES, 1 + ACTIONS)
        self.mish = nn.Mish()

    def forward(self, obs, mask):
        x = self.entry(obs)
        for block in self.blocks:
            x = block(x)
        x = self.mish(self.exit_conv(self.mish(self.exit_norm(x))))
        out = self.head(self.mish(self.dense(x.flatten(1))))
        state, action = out[:, :1], out[:, 1:]
        allowed = mask.to(out.dtype)
        mean = (action * allowed).sum(1, keepdim=True) / allowed.sum(1, keepdim=True)
        return torch.where(mask, state + action - mean, torch.full_like(action, float("-inf")))


def rename(key):
    """權重檔的鍵 → 這裡的名字；推論用不到的回傳 None。"""
    if key.endswith("num_batches_tracked"):
        return None
    parts = key.removeprefix("encoder.net.").split(".")
    index, leaf = int(parts[0]), parts[-1]
    outer = {0: "entry", BLOCKS + 1: "exit_norm", BLOCKS + 3: "exit_conv", BLOCKS + 6: "dense"}
    if index in outer:
        return f"{outer[index]}.{leaf}"
    inner = {
        "res_unit.0": "norm1", "res_unit.2": "conv1", "res_unit.3": "norm2", "res_unit.5": "conv2",
        "ca.shared_mlp.0": "squeeze", "ca.shared_mlp.2": "expand",
    }
    return f"blocks.{index - 1}.{inner['.'.join(parts[1:-1])]}.{leaf}"


def load(path):
    saved = torch.load(path, map_location="cpu", weights_only=True)
    weights = {rename(k): v for k, v in saved["mortal"].items()}
    weights.pop(None, None)
    weights.update({f"head.{k.removeprefix('net.')}": v for k, v in saved["current_dqn"].items()})
    net = PolicyNet()
    missing, extra = net.load_state_dict(weights, strict=False)
    missing = [k for k in missing if not k.endswith("num_batches_tracked")]
    if missing or extra:
        raise SystemExit(f"權重對不上：缺 {missing}，多 {extra}")
    return net.float().eval()


def strip_notes(path):
    """匯出工具會把本機路徑和原始碼位置寫進附註，拿掉；運算不變。"""
    model = onnx.load(path)
    graph = model.graph
    for item in [model, graph, *graph.node, *graph.input, *graph.output, *graph.value_info, *graph.initializer]:
        del item.metadata_props[:]
        item.doc_string = ""
    onnx.checker.check_model(model)
    onnx.save(model, path)


def main():
    source, target = Path(sys.argv[1]), Path(sys.argv[2])
    net = load(source)
    obs, mask = torch.zeros(2, ROWS, COLUMNS), torch.ones(2, ACTIONS, dtype=torch.bool)
    batch = torch.export.Dim("batch", min=1)
    torch.onnx.export(
        net, (obs, mask), str(target), input_names=["obs", "mask"], output_names=["q"],
        dynamic_shapes={"obs": {0: batch}, "mask": {0: batch}}, opset_version=18, dynamo=True, external_data=False,
    )
    strip_notes(target)
    print(f"{target}：{target.stat().st_size} 位元組，參數 {sum(p.numel() for p in net.parameters())} 個")


if __name__ == "__main__":
    main()
