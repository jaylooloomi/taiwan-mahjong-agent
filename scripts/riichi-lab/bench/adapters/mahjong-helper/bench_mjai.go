// mahjong-helper 的 mjai 轉接（MIT）。setup 腳本把這個檔案放進它的原始碼資料夾，和它的 main 套件一起編譯，
// 所以場面追蹤（roundData）、危險度（analysisTilesRisk）、推薦（simpleBestDiscardTile、getBestDefenceTile、CalculateMeld）都是它原本的函式。
//
//	mahjong-helper-mjai            讀標準輸入的 mjai，回答 request_action
//	mahjong-helper-mjai --rules push=0.3,race=1   換掉補的規則（見 benchRules；不加就是原本的固定規則）
//	mahjong-helper-mjai --cli ...  原本的命令列
//
// 它只列出推薦、沒有替玩家決定的事（有人可能聽牌時要攻要守、要不要立直、要不要吃碰、槓、九種九牌），
// 用固定規則補，回答帶 fill。規則寫在 scripts/riichi-lab/bench/notes/mahjong-helper.md；
// --rules 的規則寫在同一個資料夾的 mahjong-helper-v2.md。
package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io/ioutil"
	"math"
	"os"
	"sort"
	"strconv"
	"strings"

	"github.com/EndlessCheng/mahjong-helper/util"
	"github.com/EndlessCheng/mahjong-helper/util/model"
	"github.com/fatih/color"
)

// 它在畫面上顯示安牌的門檻：某家聽牌率超過 50%（cli.go 的 minShownTenpaiRate4，是函式內的常數，拿不到所以重寫一次）
const benchDangerRate = 50.0

// benchRules 是可以換的「補的規則」。全部是 0 就是原本的規則；推薦切哪張、哪張最安全、怎麼吃碰，都還是原版算的。
type benchRules struct {
	push   float64 // 有人危險、一向聽：好處（走到聽牌的機率 × 局收支）× push 抵得過多冒的險，就照進攻推薦切
	push2  float64 // 同上，二向聽
	fold   float64 // 有人危險、已經聽牌：（局收支 + 1500）× fold 抵不過多冒的險，就改切防守推薦
	meld   float64 // 有人危險、叫完一向聽：用同樣的算法決定可不可以叫（還要通過平常的吃碰規則）
	margin float64 // 向聽前進的吃碰：局收支大於 −margin 就叫（原本是大於 0）
	race   float64 // 向聽前進的吃碰：叫完的「走到聽牌的機率 ×（局收支 + 1500）」大於不叫的 race 倍就叫；取代 margin
	kan    float64 // 1：立直後暗槓；沒人危險、向聽不變時暗槓、加槓
	dama   float64 // 它提示默聽也夠大，而且默聽點數有這麼多，就不立直
}

var benchOpt benchRules

func parseBenchRules(text string) (o benchRules, err error) {
	at := map[string]*float64{"push": &o.push, "push2": &o.push2, "fold": &o.fold, "meld": &o.meld, "margin": &o.margin, "race": &o.race, "kan": &o.kan, "dama": &o.dama}
	for _, kv := range strings.Split(text, ",") {
		pair := strings.SplitN(kv, "=", 2)
		if len(pair) != 2 || at[pair[0]] == nil {
			return o, fmt.Errorf("不認得的規則：%s", kv)
		}
		v, er := strconv.ParseFloat(pair[1], 64)
		if er != nil || v < 0 || math.IsNaN(v) || math.IsInf(v, 0) {
			return o, fmt.Errorf("規則的數字不對：%s", kv)
		}
		*at[pair[0]] = v
	}
	return o, nil
}

// 放槍一次大約賠多少，用來把危險度（%）換成點數
const benchDealInCost = 6000.0

// 走到聽牌的機率：每巡摸到進張的機率照順序走完剩下的向聽。
// 進張數、下一步的進張數都是原版算的；副露的手還可以吃碰，進張算 1.6 倍。
func benchReach(r13 *util.Hand13AnalysisResult, pi *model.PlayerInfo) float64 {
	left := float64(util.CountOfTiles34(pi.LeftTiles34))
	if r13.Shanten <= 0 || left <= 0 {
		return 1
	}
	speed := 1.0
	if r13.IsNaki {
		speed = 1.6
	}
	at := make([]float64, r13.Shanten+1) // at[k]：還差 k 步的機率
	at[r13.Shanten] = 1
	for turn := pi.LeftDrawTilesCount / 4; turn > 0; turn-- {
		for k := 1; k <= r13.Shanten; k++ {
			waits := r13.AvgNextShantenWaitsCount
			if k == r13.Shanten {
				waits = float64(r13.Waits.AllCount())
			}
			move := at[k] * math.Min(1, speed*waits/left)
			at[k] -= move
			at[k-1] += move
		}
	}
	return at[0]
}

// 和牌的好處：局收支把沒和到的損失（1500）加回來，再乘走到聽牌的機率。
// 門清三向聽以上原版不往下算局收支（是 0），用一般立直手的 3500 代替；副露的不知道有沒有役，當成沒有好處。
func benchWorth(r13 *util.Hand13AnalysisResult, pi *model.PlayerInfo) float64 {
	gain := r13.MixedRoundPoint + 1500
	if r13.Shanten >= 3 {
		gain = 3500
		if r13.IsNaki {
			gain = 0
		}
	}
	return benchReach(r13, pi) * gain
}

// 多冒的險（危險度差幾個百分點）換成點數，抵不抵得過
func benchBrave(k, gain, risk, safest float64) bool {
	return k*math.Max(0, gain) >= (risk-safest)/100*benchDealInCost
}

type benchAction struct {
	Type       string        `json:"type"`
	Actor      int           `json:"actor"`
	Target     *int          `json:"target,omitempty"`
	Pai        string        `json:"pai,omitempty"`
	Consumed   []string      `json:"consumed,omitempty"`
	Tsumogiri  *bool         `json:"tsumogiri,omitempty"`
	Candidates []benchAction `json:"candidates,omitempty"`
}

type benchEvent struct {
	benchAction
	Seq        int           `json:"seq"`
	Possible   []benchAction `json:"possible_actions"`
	ID         int           `json:"id"`
	Bakaze     string        `json:"bakaze"`
	Kyoku      int           `json:"kyoku"`
	Honba      int           `json:"honba"`
	Oya        int           `json:"oya"`
	DoraMarker string        `json:"dora_marker"`
	Tehais     [][]string    `json:"tehais"`
}

type benchReply struct {
	Type      string     `json:"type"`
	Seq       int        `json:"seq"`
	Actor     *int       `json:"actor,omitempty"`
	Target    *int       `json:"target,omitempty"`
	Pai       string     `json:"pai,omitempty"`
	Consumed  []string   `json:"consumed,omitempty"`
	Tsumogiri *bool      `json:"tsumogiri,omitempty"`
	Fill      string     `json:"fill,omitempty"`
	Message   string     `json:"message,omitempty"`
	Info      *benchInfo `json:"info,omitempty"` // 對照用：原版的推薦
}

type benchInfo struct {
	Attack  string  `json:"attack,omitempty"`  // 進攻推薦
	Defence string  `json:"defence,omitempty"` // 防守推薦
	Danger  bool    `json:"danger"`            // 原版會顯示安牌
	Call    string  `json:"call,omitempty"`    // 鳴牌分析的第一列：用哪兩張、切哪張
	Shanten int     `json:"shanten"`
	Point   float64 `json:"point"` // 第一列的局收支
}

// 它的字牌順序：東南西北白發中，和 mjai 的 E S W N P F C 一樣
var benchHonors = "ESWNPFC"

func benchTile(pai string) (tile int, red bool) {
	if len(pai) == 1 {
		if i := strings.Index(benchHonors, pai); i >= 0 {
			return 27 + i, false
		}
	} else if s := strings.IndexByte("mps", pai[1]); s >= 0 && pai[0] >= '1' && pai[0] <= '9' {
		if len(pai) == 2 {
			return s*9 + int(pai[0]-'1'), false
		}
		if pai[0] == '5' && pai[2:] == "r" {
			return s*9 + 4, true
		}
	}
	panic("不認得的牌：" + pai)
}

func benchName(tile int) string {
	if tile < 0 {
		return ""
	}
	if tile >= 27 {
		return benchHonors[tile-27 : tile-26]
	}
	return fmt.Sprintf("%d%c", tile%9+1, "mps"[tile/9])
}

// benchTable 是 DataParser：把 mjai 事件交給原版的 roundData.analysis。
// 走天鳳那條路（事件分法和 mjai 一樣：立直宣告、打牌、新寶牌都是分開的訊息）。
type benchTable struct {
	*roundData
	e    benchEvent
	seat int

	plan      int   // 吃碰、立直時一併決定要切的牌；沒有就是 -1
	planWaits []int // 立直後的待牌
	broken    error // 這一局的場面已經壞了
}

func newBenchTable() *benchTable {
	t := &benchTable{plan: -1}
	t.roundData = newGame(t)
	t.roundData.skipOutput = true
	t.roundData.playerNumber = 4
	t.roundData.gameMode = gameModeMatch
	return t
}

func (t *benchTable) who(seat int) int { return (seat - t.seat + 4) % 4 }

func (t *benchTable) GetDataSourceType() int { return dataSourceTypeTenhou }
func (t *benchTable) GetSelfSeat() int       { return -1 }
func (t *benchTable) GetMessage() string     { return "" }
func (t *benchTable) SkipMessage() bool      { return false }
func (t *benchTable) IsLogin() bool          { return false }
func (t *benchTable) HandleLogin()           {}
func (t *benchTable) IsInit() bool           { return t.e.Type == "start_kyoku" }
func (t *benchTable) ParseInit() (roundNumber int, benNumber int, dealer int, doraIndicators []int, handTiles []int, numRedFives []int) {
	wind, _ := benchTile(t.e.Bakaze)
	marker, _ := benchTile(t.e.DoraMarker)
	numRedFives = make([]int, 3)
	for _, pai := range t.e.Tehais[t.seat] {
		tile, red := benchTile(pai)
		handTiles = append(handTiles, tile)
		if red {
			numRedFives[tile/9]++
		}
	}
	return 4*(wind-27) + t.e.Kyoku - 1, t.e.Honba, t.who(t.e.Oya), []int{marker}, handTiles, numRedFives
}
func (t *benchTable) IsSelfDraw() bool { return t.e.Type == "tsumo" && t.e.Actor == t.seat }
func (t *benchTable) ParseSelfDraw() (int, bool, int) {
	tile, red := benchTile(t.e.Pai)
	return tile, red, -1
}
func (t *benchTable) IsDiscard() bool { return t.e.Type == "dahai" }
func (t *benchTable) ParseDiscard() (who int, discardTile int, isRedFive bool, isTsumogiri bool, isReach bool, canBeMeld bool, kanDoraIndicator int) {
	discardTile, isRedFive = benchTile(t.e.Pai)
	return t.who(t.e.Actor), discardTile, isRedFive, *t.e.Tsumogiri, false, false, -1
}
func (t *benchTable) IsOpen() bool {
	_, ok := benchMelds[t.e.Type]
	return ok
}

var benchMelds = map[string]int{"chi": meldTypeChi, "pon": meldTypePon, "daiminkan": meldTypeMinkan, "ankan": meldTypeAnkan, "kakan": meldTypeKakan}

func (t *benchTable) ParseOpen() (int, *model.Meld, int) {
	m := &model.Meld{MeldType: benchMelds[t.e.Type]}
	for _, pai := range t.e.Consumed {
		tile, red := benchTile(pai)
		m.Tiles = append(m.Tiles, tile)
		m.ContainRedFive = m.ContainRedFive || red
	}
	if t.e.Pai == "" { // 暗槓
		m.CalledTile = m.Tiles[0]
	} else {
		tile, red := benchTile(t.e.Pai)
		m.CalledTile = tile
		m.Tiles = append(m.Tiles, tile)
		m.ContainRedFive = m.ContainRedFive || red
		m.RedFiveFromOthers = red && m.MeldType != meldTypeKakan
	}
	sort.Ints(m.Tiles)
	return t.who(t.e.Actor), m, -1
}
func (t *benchTable) IsReach() bool                       { return t.e.Type == "reach" }
func (t *benchTable) ParseReach() int                     { return t.who(t.e.Actor) }
func (t *benchTable) IsFuriten() bool                     { return false }
func (t *benchTable) IsRoundWin() bool                    { return false } // 和牌、流局不影響打法，不交給它（原版只會印字）
func (t *benchTable) ParseRoundWin() ([]int, []int)       { return nil, nil }
func (t *benchTable) IsRyuukyoku() bool                   { return false }
func (t *benchTable) ParseRyuukyoku() (int, []int, []int) { return 0, nil, nil }
func (t *benchTable) IsNukiDora() bool                    { return false }
func (t *benchTable) ParseNukiDora() (int, bool)          { return 0, false }
func (t *benchTable) IsNewDora() bool                     { return t.e.Type == "dora" }
func (t *benchTable) ParseNewDora() (kanDoraIndicator int) {
	kanDoraIndicator, _ = benchTile(t.e.DoraMarker)
	return
}

func (t *benchTable) on(e benchEvent) (err error) {
	defer func() {
		if x := recover(); x != nil {
			err = fmt.Errorf("%s: %v", e.Type, x)
		}
	}()
	t.e = e
	// 吃碰的回答只是想叫，可能被別家的碰、槓搶走。有人摸牌，或別家打牌、鳴牌，就表示那次沒叫成，預定要切的牌作廢。
	// 立直成立、新寶牌會夾在回答和自己的吃碰中間，不能算。
	_, meld := benchMelds[e.Type]
	if e.Type == "tsumo" || (e.Actor != t.seat && (meld || e.Type == "dahai")) {
		t.plan = -1
	}
	switch e.Type {
	case "start_game":
		*t = *newBenchTable()
		t.roundData.parser = t
		t.seat = e.ID
		return nil
	case "start_kyoku":
		t.plan, t.planWaits = -1, nil
	case "dahai":
		if e.Actor == t.seat {
			t.plan = -1
			if t.players[0].isReached && t.planWaits == nil {
				// 立直宣言牌：原版從這裡開始不再更新自己的手牌，所以現在就記下待牌（程序重開、重放紀錄時也算得出來）
				hand := append([]int{}, t.counts...)
				tile, _ := benchTile(e.Pai)
				hand[tile]--
				_, waits := util.CalculateShantenAndWaits13(hand, t.leftCounts)
				t.planWaits = waits.AvailableTiles()
				if t.planWaits == nil {
					t.planWaits = []int{}
				}
			}
		}
	}
	return t.analysis()
}

// 有沒有人的聽牌率高到原版會顯示安牌
func benchDanger(l riskInfoList) bool {
	for _, ri := range l[1:] {
		if ri.tenpaiRate > benchDangerRate {
			return true
		}
	}
	return false
}

func benchFind(list []benchAction, kind string) *benchAction {
	for i := range list {
		if list[i].Type == kind {
			return &list[i]
		}
	}
	return nil
}

func (t *benchTable) answer(a *benchAction, fill []string, info *benchInfo) *benchReply {
	r := &benchReply{Type: a.Type, Pai: a.Pai, Consumed: a.Consumed, Tsumogiri: a.Tsumogiri, Target: a.Target, Fill: strings.Join(fill, "＋"), Info: info}
	if a.Type != "none" {
		r.Actor = &t.seat
	}
	return r
}

// 切這種牌的哪一張：不是赤的優先（原版只剩赤五才算切赤五），同樣的牌剛摸的優先
func benchCut(list []benchAction, tile int) *benchAction {
	var best *benchAction
	score := -1
	for i := range list {
		a := &list[i]
		if a.Type != "dahai" {
			continue
		}
		k, red := benchTile(a.Pai)
		if k != tile {
			continue
		}
		s := 0
		if !red {
			s += 2
		}
		if *a.Tsumogiri {
			s++
		}
		if s > score {
			best, score = a, s
		}
	}
	return best
}

func (t *benchTable) decide(can []benchAction) (r *benchReply, err error) {
	defer func() {
		if x := recover(); x != nil {
			r, err = nil, fmt.Errorf("request_action: %v", x)
		}
	}()
	// 只有一種做法（立直後摸切等），不用問
	if len(can) == 1 {
		return t.answer(&can[0], nil, nil), nil
	}
	if t.players[0].isReached && t.plan < 0 { // 立直後：原版進入看戲模式，不再分析
		if win := benchFind(can, "hora"); win != nil {
			tile, _ := benchTile(win.Pai)
			if util.InInts(tile, t.planWaits) {
				return t.answer(win, nil, nil), nil
			}
			return t.answer(win, []string{"和牌：不在它列出的進張"}, nil), nil
		}
		if kan := benchFind(can, "ankan"); kan != nil && benchOpt.kan > 0 { // 介面只列待牌不變的
			return t.answer(kan, []string{"槓：立直後暗槓"}, nil), nil
		}
		if cut := benchFind(can, "dahai"); cut != nil {
			return t.answer(cut, []string{"不槓"}, nil), nil
		}
	}
	if t.plan >= 0 {
		// 吃碰之後、立直宣言：要切的牌在上一步已經一起決定
		cut := benchCut(can, t.plan)
		if cut == nil {
			return nil, fmt.Errorf("預定要切的 %s 不能切", benchName(t.plan))
		}
		return t.answer(cut, nil, nil), nil
	}
	if benchFind(can, "none") != nil {
		return t.claim(can)
	}
	return t.turn(can)
}

// 摸牌後
func (t *benchTable) turn(can []benchAction) (*benchReply, error) {
	pi := t.newModelPlayerInfo()
	shanten := util.CalculateShanten(pi.HandTiles34)
	if win := benchFind(can, "hora"); win != nil {
		if shanten == -1 { // 【已和牌】
			return t.answer(win, nil, nil), nil
		}
		return t.answer(win, []string{"和牌：它不認得國士"}, nil), nil
	}
	if a := benchFind(can, "ryukyoku"); a != nil {
		return t.answer(a, []string{"九種九牌：流局"}, nil), nil
	}
	fill := []string{}
	if benchFind(can, "ankan") != nil || benchFind(can, "kakan") != nil {
		fill = append(fill, "不槓")
	}

	attack := simpleBestDiscardTile(pi)
	if attack < 0 {
		return nil, fmt.Errorf("原版沒有推薦")
	}
	risks := t.analysisTilesRisk()
	danger := benchDanger(risks)
	defence := risks.mixedRiskTable().getBestDefenceTile(pi.HandTiles34)
	info := &benchInfo{Attack: benchName(attack), Defence: benchName(defence), Danger: danger, Shanten: shanten}
	if benchOpt.kan > 0 && !danger {
		if kan := benchKan(can, pi, shanten); kan != nil {
			return t.answer(kan, []string{"槓：沒人危險、向聽不變"}, info), nil
		}
	}

	tile := attack
	if danger && defence >= 0 && shanten >= 1 {
		if defence != attack && benchPush(pi, shanten, attack, defence, risks.mixedRiskTable()) {
			fill = append(fill, "攻守：沒聽牌選進攻推薦（值得冒險）")
		} else {
			tile = defence
			if defence != attack {
				fill = append(fill, "攻守：沒聽牌選防守推薦")
			}
		}
	} else if danger && defence >= 0 && defence != attack {
		if benchFold(pi, attack, defence, risks.mixedRiskTable()) {
			tile = defence
			fill = append(fill, "攻守：聽牌選防守推薦（不值得冒險）")
		} else {
			fill = append(fill, "攻守：聽牌選進攻推薦")
		}
	}

	folded := tile != attack // 聽牌也退守：不立直（不加規則時，聽牌一定切進攻推薦）
	if reach := benchFind(can, "reach"); reach != nil && shanten == 0 && !folded {
		// 這張是第一列；看那一列的立直點數
		_, results, _ := util.CalculateShantenWithImproves14(pi)
		first := results[0]
		info.Point = first.Result13.MixedRoundPoint
		for i := range reach.Candidates {
			reach.Candidates[i].Type = "dahai"
		}
		if first.DiscardTile == tile && first.Result13.RiichiPoint > 0 && benchCut(reach.Candidates, tile) != nil {
			r13 := first.Result13
			enough := r13.FuritenRate == 0 && r13.DamaPoint >= 5200 && r13.DamaWaits.AllCount() == r13.Waits.AllCount()
			if enough && benchOpt.dama > 0 && r13.DamaPoint >= benchOpt.dama {
				return t.answer(benchCut(can, tile), append(fill, "不立直：它提示默聽也夠大"), info), nil
			}
			t.plan = tile
			if enough {
				fill = append(fill, "立直：它提示默聽也夠大")
			} else {
				fill = append(fill, "立直")
			}
			return t.answer(&benchAction{Type: "reach"}, fill, info), nil
		}
		fill = append(fill, "不立直：立直點數是 0")
	}
	cut := benchCut(can, tile)
	if cut == nil {
		return nil, fmt.Errorf("推薦的 %s 不能切", benchName(tile))
	}
	return t.answer(cut, fill, info), nil
}

// 進攻推薦那一列；推薦退向聽時不在裡面
func benchRow(pi *model.PlayerInfo, tile int) *util.Hand13AnalysisResult {
	_, results, _ := util.CalculateShantenWithImproves14(pi)
	for _, r := range results {
		if r.DiscardTile == tile {
			return r.Result13
		}
	}
	return nil
}

func benchPush(pi *model.PlayerInfo, shanten, attack, defence int, risk riskTable) bool {
	k := 0.0
	if shanten == 1 {
		k = benchOpt.push
	} else if shanten == 2 {
		k = benchOpt.push2
	}
	if k == 0 {
		return false
	}
	r13 := benchRow(pi, attack)
	return r13 != nil && r13.MixedRoundPoint > 0 && benchBrave(k, benchReach(r13, pi)*r13.MixedRoundPoint, risk[attack], risk[defence])
}

func benchFold(pi *model.PlayerInfo, attack, defence int, risk riskTable) bool {
	if benchOpt.fold == 0 {
		return false
	}
	r13 := benchRow(pi, attack)
	return r13 != nil && !benchBrave(benchOpt.fold, r13.MixedRoundPoint+1500, risk[attack], risk[defence])
}

// 沒人危險時的暗槓、加槓：拿掉那些牌，向聽不能變差（原版沒有槓的分析，只用它的向聽數）
func benchKan(can []benchAction, pi *model.PlayerInfo, shanten int) *benchAction {
	for i := range can {
		a := &can[i]
		if a.Type != "ankan" && a.Type != "kakan" {
			continue
		}
		hand := append([]int{}, pi.HandTiles34...)
		if a.Type == "ankan" {
			tile, _ := benchTile(a.Consumed[0])
			hand[tile] -= 4
		} else {
			tile, _ := benchTile(a.Pai)
			hand[tile]--
		}
		if util.CalculateShanten(hand) <= shanten {
			return a
		}
	}
	return nil
}

// 別家打牌後
func (t *benchTable) claim(can []benchAction) (*benchReply, error) {
	pi := t.newModelPlayerInfo()
	pass := benchFind(can, "none")
	now := util.CalculateShantenWithImproves13(pi)
	if win := benchFind(can, "hora"); win != nil {
		tile, _ := benchTile(win.Pai)
		if _, ok := now.Waits[tile]; ok && now.Shanten == 0 {
			return t.answer(win, nil, nil), nil
		}
		return t.answer(win, []string{"和牌：不在它列出的進張"}, nil), nil
	}
	fill := []string{}
	if benchFind(can, "daiminkan") != nil {
		fill = append(fill, "不槓")
	}
	var pai string
	allowChi := false
	for _, a := range can {
		if a.Type == "chi" || a.Type == "pon" {
			pai = a.Pai
			allowChi = allowChi || a.Type == "chi"
		}
	}
	if pai == "" {
		return t.answer(pass, fill, nil), nil
	}
	tile, red := benchTile(pai)
	shanten, results, _ := util.CalculateMeld(pi, tile, red, allowChi)
	risks := t.analysisTilesRisk()
	danger := benchDanger(risks)
	info := &benchInfo{Shanten: now.Shanten, Danger: danger}
	if len(results) == 0 {
		return t.answer(pass, append(fill, "不吃碰：叫了沒有能切的牌"), info), nil
	}
	best := results[0]
	info.Call = benchName(best.OpenTiles[0]) + benchName(best.OpenTiles[1]) + ">" + benchName(best.DiscardTile)
	info.Point = best.Result13.MixedRoundPoint

	why := ""
	switch {
	case danger && shanten >= 1 && !t.brave(pi, best, shanten, risks):
		why = "不吃碰：有人可能聽牌、叫了也沒聽"
	case shanten < now.Shanten:
		if shanten == 0 && best.LeftDrawTilesCount > 0 && best.LeftDrawTilesCount <= 16 {
			why = "吃碰：它提示考慮型聽"
		} else if benchOpt.race > 0 {
			// 叫完的副露還沒寫進 pi，但算進張只看剩餘的牌，不受影響
			if benchWorth(best.Result13, pi) > benchOpt.race*benchWorth(now, pi) {
				why = "吃碰：叫了比較快又夠大"
			} else {
				why = "不吃碰：叫了沒有比較划算"
			}
		} else if benchOpt.margin > 0 && best.Result13.MixedRoundPoint <= 0 && best.Result13.MixedRoundPoint > -benchOpt.margin && shanten <= 2 {
			why = "吃碰：向聽前進、局收支虧得不多"
		} else if best.Result13.MixedRoundPoint > 0 {
			why = "吃碰：向聽前進、局收支是正的"
		} else {
			why = "不吃碰：局收支不是正的"
		}
	case shanten == 0 && now.Shanten == 0 && best.Result13.MixedRoundPoint > now.MixedRoundPoint:
		why = "吃碰：一樣聽牌、局收支變高"
	default:
		why = "不吃碰：沒有比較好"
	}
	fill = append(fill, why)
	if strings.HasPrefix(why, "不") {
		return t.answer(pass, fill, info), nil
	}
	// 介面把用赤五的吃法排在前面；赤牌放進副露，手上留普通的
	want := []int{best.OpenTiles[0], best.OpenTiles[1]}
	sort.Ints(want)
	for i := range can {
		a := &can[i]
		if a.Type != "chi" && a.Type != "pon" {
			continue
		}
		x, _ := benchTile(a.Consumed[0])
		y, _ := benchTile(a.Consumed[1])
		got := []int{x, y}
		sort.Ints(got)
		if got[0] == want[0] && got[1] == want[1] {
			t.plan = best.DiscardTile
			return t.answer(a, fill, info), nil
		}
	}
	// 介面沒有給這種吃法
	return nil, fmt.Errorf("推薦的吃碰 %s 不能叫", info.Call)
}

// 有人危險時，叫完還是一向聽，值不值得
func (t *benchTable) brave(pi *model.PlayerInfo, best *util.Hand14AnalysisResult, shanten int, risks riskInfoList) bool {
	if benchOpt.meld == 0 || shanten != 1 {
		return false
	}
	risk := risks.mixedRiskTable()
	defence := risk.getBestDefenceTile(pi.HandTiles34)
	if defence < 0 {
		return true
	}
	r13 := best.Result13
	return benchBrave(benchOpt.meld, benchReach(r13, pi)*r13.MixedRoundPoint, risk[best.DiscardTile], risk[defence])
}

func benchServe() {
	out := bufio.NewWriter(os.Stdout)
	// 原版會往標準輸出印字，全部丟掉；數量對不起來時改成直接出錯（原版的除錯模式），才不會錯了還繼續算
	if null, err := os.OpenFile(os.DevNull, os.O_WRONLY, 0); err == nil {
		os.Stdout = null
	}
	color.Output = ioutil.Discard
	debugMode = true

	t := newBenchTable()
	in := bufio.NewReaderSize(os.Stdin, 1<<20)
	for {
		line, err := in.ReadBytes('\n')
		if len(line) > 1 {
			var e benchEvent
			if er := json.Unmarshal(line, &e); er != nil {
				t.broken = er
			} else if e.Type == "request_action" {
				var r *benchReply
				er := t.broken
				if er == nil {
					r, er = t.decide(e.Possible)
				}
				if er != nil {
					r = &benchReply{Type: "error", Message: er.Error()}
				}
				r.Seq = e.Seq
				b, _ := json.Marshal(r)
				out.Write(b)
				out.WriteByte('\n')
				out.Flush()
			} else {
				if e.Type == "start_game" || e.Type == "start_kyoku" {
					t.broken = nil
				}
				if t.broken == nil {
					t.broken = t.on(e)
				}
			}
		}
		if err != nil {
			return
		}
	}
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "--cli" {
		os.Args = append(os.Args[:1], os.Args[2:]...)
		upstreamMain()
		return
	}
	if len(os.Args) > 1 {
		var err error
		if len(os.Args) != 3 || os.Args[1] != "--rules" {
			err = fmt.Errorf("參數只有 --rules 名稱=數字,…")
		} else {
			benchOpt, err = parseBenchRules(os.Args[2])
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(2)
		}
	}
	benchServe()
}
