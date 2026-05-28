const STORAGE_KEY = "effichain-mvp-state";
const USE_API = window.location.protocol !== "file:";

const seedState = {
  user: {
    name: "林一",
    balance: 36,
    points: 120,
    trust: 86,
    completed: 1,
    badges: ["7 日坚持者", "认真监督者"],
  },
  challenges: [
    {
      id: "ch_early_7",
      title: "连续早起 7 天",
      task: "每天 7:30 前上传起床照片和今日计划。",
      proofType: "文字 + 图片",
      days: 7,
      currentDay: 3,
      passedDays: 2,
      deposit: 7,
      status: "active",
      checkins: [
        { day: 1, status: "passed", votes: 6, proof: "7:12 起床照片 + 今日计划" },
        { day: 2, status: "passed", votes: 5, proof: "7:20 起床照片 + 复盘" },
      ],
    },
    {
      id: "ch_run_10",
      title: "10 天跑步计划",
      task: "每天完成 3 公里跑步并上传运动截图。",
      proofType: "运动截图",
      days: 10,
      currentDay: 5,
      passedDays: 4,
      deposit: 10,
      status: "active",
      checkins: [
        { day: 1, status: "passed", votes: 7, proof: "3.2 公里截图" },
        { day: 2, status: "passed", votes: 6, proof: "3.5 公里截图" },
        { day: 3, status: "passed", votes: 5, proof: "3.1 公里截图" },
        { day: 4, status: "passed", votes: 6, proof: "3.4 公里截图" },
      ],
    },
  ],
  reviews: [
    {
      id: "rv_101",
      owner: "匿名挑战者 204",
      title: "英语阅读 30 分钟",
      day: 4,
      proof: "上传了阅读 App 计时截图，并写下 120 字阅读摘要。",
      votes: { pass: 4, reject: 1, need: 0 },
    },
    {
      id: "rv_102",
      owner: "匿名挑战者 517",
      title: "无糖饮食挑战",
      day: 2,
      proof: "提交了三餐照片，晚餐饮料标签不清晰。",
      votes: { pass: 3, reject: 1, need: 1 },
    },
    {
      id: "rv_103",
      owner: "匿名挑战者 088",
      title: "每日写作 800 字",
      day: 8,
      proof: "提交了文档截图和字数统计，共 946 字。",
      votes: { pass: 4, reject: 0, need: 0 },
    },
  ],
  logs: [
    "系统创建了 Web2 MVP 本地账本：押金由平台账户托管，结算按 80% / 15% / 5% 执行。",
    "连续早起 7 天挑战第 2 天获得 5 票通过，监督留言已记录。",
    "10 天跑步计划第 4 天获得 6 票通过，等待第 5 天打卡。",
  ],
};

let state = null;

const viewTitles = {
  dashboard: "目标与监督概览",
  create: "创建押金挑战",
  checkin: "提交今日打卡",
  review: "处理监督任务",
  profile: "个人中心",
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function money(value) {
  return `${Number(value).toFixed(2).replace(/\.00$/, "")} 元`;
}

function settlementFor(deposit) {
  return {
    refund: deposit * 0.8,
    reviewPool: deposit * 0.15,
    platform: deposit * 0.05,
  };
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2200);
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "请求失败");
  }

  return payload;
}

async function loadState() {
  if (USE_API) {
    state = await apiRequest("/api/state");
    return;
  }

  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) {
    state = clone(seedState);
    saveLocalState();
    return;
  }

  try {
    state = JSON.parse(stored);
  } catch {
    state = clone(seedState);
    saveLocalState();
  }
}

function saveLocalState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

async function mutate(path, body = {}) {
  if (USE_API) {
    state = await apiRequest(path, {
      method: "POST",
      body: JSON.stringify(body),
    });
    render();
    return;
  }

  runLocalMutation(path, body);
  saveLocalState();
  render();
}

function runLocalMutation(path, body) {
  if (path === "/api/challenges") {
    createLocalChallenge(body);
    return;
  }

  let match = path.match(/^\/api\/challenges\/([^/]+)\/checkins$/);
  if (match) {
    submitLocalCheckin(match[1], body.proof);
    return;
  }

  match = path.match(/^\/api\/challenges\/([^/]+)\/approve$/);
  if (match) {
    approveLocalCheckin(match[1]);
    return;
  }

  match = path.match(/^\/api\/reviews\/([^/]+)\/vote$/);
  if (match) {
    voteLocalReview(match[1], body);
    return;
  }

  if (path === "/api/reviews/seed") {
    seedLocalReviewTask();
    return;
  }

  if (path === "/api/wallet/top-up") {
    state.user.balance += Number(body.amount || 20);
    state.logs.unshift(`演示账户模拟充值 ${Number(body.amount || 20)} 元。`);
    return;
  }

  if (path === "/api/reset") {
    state = clone(seedState);
  }
}

function createLocalChallenge(body) {
  const days = Number(body.days);
  const deposit = days;

  if (!body.title || !body.task || !Number.isInteger(days) || days < 1 || days > 60) {
    throw new Error("请补全挑战信息。");
  }

  if (state.user.balance < deposit) {
    throw new Error("余额不足，当前 MVP 可在个人中心模拟充值。");
  }

  state.user.balance -= deposit;
  state.challenges.unshift({
    id: `ch_${Date.now()}`,
    title: body.title,
    task: body.task,
    proofType: body.proofType,
    days,
    currentDay: 1,
    passedDays: 0,
    deposit,
    status: "active",
    checkins: [],
  });
  state.logs.unshift(`你创建了“${body.title}”，托管押金 ${money(deposit)}。`);
}

function submitLocalCheckin(challengeId, proof) {
  const challenge = state.challenges.find((item) => item.id === challengeId);
  if (!challenge || !proof?.trim()) {
    throw new Error("请先填写今日打卡证明。");
  }

  if (challenge.checkins.some((item) => item.day === challenge.currentDay)) {
    throw new Error("今日已经提交过打卡。");
  }

  challenge.checkins.push({
    day: challenge.currentDay,
    status: "pending",
    votes: 0,
    proof: proof.trim(),
  });
  state.logs.unshift(
    `${challenge.title} 第 ${challenge.currentDay} 天已提交打卡，等待 7 名陌生监督者审核。`,
  );
}

function approveLocalCheckin(challengeId) {
  const challenge = state.challenges.find((item) => item.id === challengeId);
  const checkin = challenge?.checkins.find((item) => item.day === challenge.currentDay);

  if (!checkin || checkin.status !== "pending") {
    throw new Error("当前没有待审核打卡。");
  }

  checkin.status = "passed";
  checkin.votes = 5;
  challenge.passedDays += 1;
  state.logs.unshift(`${challenge.title} 第 ${challenge.currentDay} 天获得 5/7 票通过。`);

  if (challenge.passedDays >= challenge.days) {
    completeLocalChallenge(challenge);
  } else {
    challenge.currentDay += 1;
  }
}

function completeLocalChallenge(challenge) {
  const settlement = settlementFor(challenge.deposit);
  challenge.status = "appeal";
  state.user.balance += settlement.refund;
  state.user.points += Math.round(settlement.reviewPool * 100);
  state.user.trust = Math.min(100, state.user.trust + 3);
  state.user.completed += 1;

  const badge = `${challenge.days} 日挑战完成者`;
  if (!state.user.badges.includes(badge)) {
    state.user.badges.push(badge);
  }

  state.logs.unshift(
    `${challenge.title} 已完成，进入 48 小时申诉期；系统已模拟返还 ${money(settlement.refund)}。`,
  );
}

function voteLabel(type) {
  return { pass: "通过", reject: "不通过", need: "需补充" }[type];
}

function voteLocalReview(reviewId, body) {
  const review = state.reviews.find((item) => item.id === reviewId);
  if (!review || !["pass", "reject", "need"].includes(body.type)) {
    throw new Error("监督任务不存在或投票类型无效。");
  }

  review.votes[body.type] += 1;
  state.user.points += 6;
  state.user.trust = Math.min(100, state.user.trust + 1);
  state.logs.unshift(
    `你完成了 ${review.title} 的匿名监督，投票为“${voteLabel(body.type)}”${
      body.comment?.trim() ? `，留言：“${body.comment.trim()}”` : ""
    }。`,
  );

  const totalVotes = review.votes.pass + review.votes.reject + review.votes.need;
  if (totalVotes >= 7 || review.votes.pass >= 5) {
    state.reviews = state.reviews.filter((item) => item.id !== reviewId);
    state.logs.unshift(`${review.title} 已完成 7 人审核流程，结果进入 48 小时申诉期。`);
  }
}

function seedLocalReviewTask() {
  const id = Date.now();
  const titles = ["番茄钟学习", "晚间拉伸", "论文阅读", "戒短视频"];
  const title = titles[id % titles.length];

  state.reviews.unshift({
    id: `rv_${id}`,
    owner: `匿名挑战者 ${String(id).slice(-3)}`,
    title,
    day: 1 + (id % 9),
    proof: "提交了文字说明和图片证明，请按照挑战要求判断是否达成。",
    votes: { pass: 2, reject: 0, need: 1 },
  });
  state.logs.unshift(`系统为你分配了新的监督任务：${title}。`);
}

function switchView(viewName) {
  document.querySelectorAll(".view").forEach((view) => {
    view.classList.toggle("active", view.id === `${viewName}-view`);
  });

  document.querySelectorAll(".nav-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.view === viewName);
  });

  document.querySelector("#view-title").textContent = viewTitles[viewName];
}

function empty(text) {
  const div = document.createElement("div");
  div.className = "empty-state";
  div.textContent = text;
  return div;
}

function renderChallenge(challenge, mode = "summary") {
  const template = document.querySelector("#challenge-template");
  const node = template.content.firstElementChild.cloneNode(true);
  const progress = Math.round((challenge.passedDays / challenge.days) * 100);
  const settlement = settlementFor(challenge.deposit);
  const todayCheckin = challenge.checkins.find((item) => item.day === challenge.currentDay);
  const hasToday = Boolean(todayCheckin);

  node.querySelector("h4").textContent = challenge.title;
  node.querySelector("p").textContent = challenge.task;
  node.querySelector(".status-pill").textContent =
    challenge.status === "active" ? "进行中" : "申诉期";
  node.querySelector(".status-pill").classList.toggle("pending", challenge.status !== "active");
  node.querySelector(".progress-track span").style.width = `${progress}%`;
  node.querySelector(".challenge-meta").innerHTML = [
    `<span>${challenge.passedDays}/${challenge.days} 天通过</span>`,
    `<span>押金 ${money(challenge.deposit)}</span>`,
    `<span>成功返还 ${money(settlement.refund)}</span>`,
    `<span>${challenge.proofType}</span>`,
  ].join("");

  const actions = node.querySelector(".challenge-actions");

  if (mode === "checkin") {
    const textarea = document.createElement("textarea");
    textarea.rows = 3;
    textarea.placeholder = hasToday
      ? "今日已提交，等待 7 名陌生监督者审核"
      : "写下今日证明，例如：7:12 起床照片 + 今日计划";
    textarea.value = todayCheckin?.proof || "";
    textarea.disabled = hasToday || challenge.status !== "active";

    const button = document.createElement("button");
    button.className = "primary-button";
    button.type = "button";
    button.textContent = hasToday ? "已提交" : "提交打卡";
    button.disabled = hasToday || challenge.status !== "active";
    button.addEventListener("click", () => submitCheckin(challenge.id, textarea.value));

    actions.append(textarea, button);

    if (todayCheckin?.status === "pending") {
      const passButton = document.createElement("button");
      passButton.className = "secondary-button";
      passButton.type = "button";
      passButton.textContent = "模拟 5 票通过";
      passButton.addEventListener("click", () => approveOwnCheckin(challenge.id));
      actions.append(passButton);
    }
  } else {
    const button = document.createElement("button");
    button.className = "secondary-button";
    button.type = "button";
    button.textContent = "去打卡";
    button.addEventListener("click", () => {
      switchView("checkin");
      render();
    });
    actions.append(button);
  }

  return node;
}

function renderReview(review, compact = false) {
  const template = document.querySelector("#review-template");
  const node = template.content.firstElementChild.cloneNode(true);
  const totalVotes = review.votes.pass + review.votes.reject + review.votes.need;

  node.querySelector(".eyebrow").textContent =
    `${review.owner} / 第 ${review.day} 天 / 已有 ${totalVotes} 票`;
  node.querySelector("h4").textContent = review.title;
  node.querySelector(".review-proof").textContent = review.proof;

  if (compact) {
    node.querySelector("textarea").remove();
    node.querySelector(".vote-row").remove();
    return node;
  }

  const textarea = node.querySelector("textarea");
  node
    .querySelector(".pass-button")
    .addEventListener("click", () => vote(review.id, "pass", textarea.value));
  node
    .querySelector(".reject-button")
    .addEventListener("click", () => vote(review.id, "reject", textarea.value));
  node
    .querySelector(".need-button")
    .addEventListener("click", () => vote(review.id, "need", textarea.value));

  return node;
}

async function submitCheckin(challengeId, proof) {
  try {
    await mutate(`/api/challenges/${challengeId}/checkins`, { proof });
    showToast("打卡已提交，进入匿名监督队列");
  } catch (error) {
    showToast(error.message);
  }
}

async function approveOwnCheckin(challengeId) {
  try {
    await mutate(`/api/challenges/${challengeId}/approve`);
    showToast("今日打卡已通过");
  } catch (error) {
    showToast(error.message);
  }
}

async function vote(reviewId, type, comment) {
  try {
    await mutate(`/api/reviews/${reviewId}/vote`, { type, comment });
    showToast("监督记录已提交，信誉分 +1");
  } catch (error) {
    showToast(error.message);
  }
}

async function addChallenge(event) {
  event.preventDefault();
  const title = document.querySelector("#goal-title").value.trim();
  const days = Number(document.querySelector("#goal-days").value);
  const task = document.querySelector("#goal-task").value.trim();
  const proofType = document.querySelector("#goal-proof").value;

  try {
    await mutate("/api/challenges", { title, days, task, proofType });
    event.target.reset();
    document.querySelector("#goal-days").value = 7;
    updateSettlementPreview();
    switchView("dashboard");
    showToast("挑战已创建，押金已进入平台托管账本");
  } catch (error) {
    showToast(error.message);
  }
}

async function seedReviewTask() {
  try {
    await mutate("/api/reviews/seed");
    showToast("已补充一条模拟监督任务");
  } catch (error) {
    showToast(error.message);
  }
}

async function topUpBalance() {
  try {
    await mutate("/api/wallet/top-up", { amount: 20 });
    showToast("已模拟充值 20 元");
  } catch (error) {
    showToast(error.message);
  }
}

async function resetDemo() {
  try {
    await mutate("/api/reset");
    updateSettlementPreview();
    showToast("演示数据已重置");
  } catch (error) {
    showToast(error.message);
  }
}

function updateSettlementPreview() {
  const days = Number(document.querySelector("#goal-days").value || 0);
  const deposit = Math.max(0, days);
  const settlement = settlementFor(deposit);

  document.querySelector("#settlement-preview").innerHTML = [
    `<div><span>预计押金</span><strong>${money(deposit)}</strong></div>`,
    `<div><span>成功返还 80%</span><strong>${money(settlement.refund)}</strong></div>`,
    `<div><span>监督奖励池 15%</span><strong>${money(settlement.reviewPool)}</strong></div>`,
    `<div><span>平台维护 5%</span><strong>${money(settlement.platform)}</strong></div>`,
    `<div><span>审核规则</span><strong>7 人审核，5 人通过</strong></div>`,
  ].join("");
}

function render() {
  if (!state) return;

  document.querySelector("#current-user").textContent = state.user.name;
  document.querySelector("#metric-active").textContent = state.challenges.filter(
    (item) => item.status === "active",
  ).length;
  document.querySelector("#metric-reviews").textContent = state.reviews.length;
  document.querySelector("#metric-balance").textContent = money(state.user.balance);
  document.querySelector("#metric-trust").textContent = state.user.trust;
  document.querySelector("#profile-balance").textContent = money(state.user.balance);
  document.querySelector("#profile-points").textContent = state.user.points;
  document.querySelector("#profile-trust").textContent = state.user.trust;
  document.querySelector("#profile-completed").textContent = state.user.completed;

  const activeList = document.querySelector("#active-challenges");
  activeList.replaceChildren();
  state.challenges.forEach((challenge) => activeList.append(renderChallenge(challenge)));
  if (!state.challenges.length) activeList.append(empty("还没有挑战，先创建一个 1 天小目标。"));

  const checkinList = document.querySelector("#checkin-list");
  checkinList.replaceChildren();
  state.challenges
    .filter((challenge) => challenge.status === "active")
    .forEach((challenge) => checkinList.append(renderChallenge(challenge, "checkin")));
  if (!checkinList.children.length) checkinList.append(empty("暂无需要打卡的挑战。"));

  const reviewList = document.querySelector("#review-list");
  const reviewPreview = document.querySelector("#review-preview");
  reviewList.replaceChildren();
  reviewPreview.replaceChildren();
  state.reviews.forEach((review) => reviewList.append(renderReview(review)));
  state.reviews.slice(0, 2).forEach((review) => reviewPreview.append(renderReview(review, true)));
  if (!state.reviews.length) reviewList.append(empty("当前没有监督任务，可以稍后再来。"));
  if (!state.reviews.length) reviewPreview.append(empty("暂无待审核内容。"));

  const badges = document.querySelector("#badge-list");
  badges.replaceChildren();
  state.user.badges.forEach((badge) => {
    const item = document.createElement("div");
    item.className = "badge";
    item.innerHTML = `<span>已获得</span><strong>${badge}</strong>`;
    badges.append(item);
  });

  const log = document.querySelector("#activity-log");
  log.replaceChildren();
  state.logs.slice(0, 8).forEach((entry) => {
    const item = document.createElement("div");
    item.className = "log-item";
    item.textContent = entry;
    log.append(item);
  });
}

function bindEvents() {
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.view));
  });

  document.querySelectorAll("[data-view-link]").forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.viewLink));
  });

  document.querySelector("#challenge-form").addEventListener("submit", addChallenge);
  document.querySelector("#goal-days").addEventListener("input", updateSettlementPreview);
  document.querySelector("#seed-review").addEventListener("click", seedReviewTask);
  document.querySelector("#top-up-balance").addEventListener("click", topUpBalance);
  document.querySelector("#reset-demo").addEventListener("click", resetDemo);
}

async function init() {
  bindEvents();
  updateSettlementPreview();

  try {
    await loadState();
  } catch (error) {
    state = clone(seedState);
    showToast(`后端连接失败，已切换本地演示：${error.message}`);
  }

  render();
}

init();
