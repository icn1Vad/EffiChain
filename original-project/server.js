const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DB_PATH = path.join(DATA_DIR, "db.json");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
};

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
    "系统创建了 Web2 MVP 后端账本：押金由平台账户托管，结算按 80% / 15% / 5% 执行。",
    "连续早起 7 天挑战第 2 天获得 5 票通过，监督留言已记录。",
    "10 天跑步计划第 4 天获得 6 票通过，等待第 5 天打卡。",
  ],
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function ensureDatabase() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(DB_PATH)) {
    writeState(clone(seedState));
  }
}

function readState() {
  ensureDatabase();
  return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
}

function writeState(state) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  fs.writeFileSync(DB_PATH, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function settlementFor(deposit) {
  return {
    refund: deposit * 0.8,
    reviewPool: deposit * 0.15,
    platform: deposit * 0.05,
  };
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  response.end(JSON.stringify(payload));
}

function sendError(response, statusCode, message) {
  sendJson(response, statusCode, { error: message });
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        request.destroy();
        reject(new Error("Request body is too large."));
      }
    });
    request.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    request.on("error", reject);
  });
}

function safeText(value, fallback = "") {
  return String(value || fallback).trim();
}

function createChallenge(state, body) {
  const title = safeText(body.title);
  const task = safeText(body.task);
  const proofType = safeText(body.proofType, "文字 + 图片");
  const days = Number(body.days);

  if (!title || !task || !Number.isInteger(days) || days < 1 || days > 60) {
    throw new Error("请提供有效的目标名称、每日任务和 1-60 天挑战周期。");
  }

  const deposit = days;
  if (state.user.balance < deposit) {
    throw new Error("余额不足，无法创建挑战。");
  }

  const challenge = {
    id: `ch_${Date.now()}`,
    title,
    task,
    proofType,
    days,
    currentDay: 1,
    passedDays: 0,
    deposit,
    status: "active",
    checkins: [],
  };

  state.user.balance -= deposit;
  state.challenges.unshift(challenge);
  state.logs.unshift(`你创建了“${title}”，托管押金 ${deposit} 元。`);
  return challenge;
}

function findChallenge(state, id) {
  return state.challenges.find((challenge) => challenge.id === id);
}

function submitCheckin(state, challengeId, body) {
  const challenge = findChallenge(state, challengeId);
  const proof = safeText(body.proof);

  if (!challenge) {
    throw new Error("挑战不存在。");
  }

  if (challenge.status !== "active") {
    throw new Error("当前挑战不在进行中。");
  }

  if (!proof) {
    throw new Error("请填写今日打卡证明。");
  }

  const exists = challenge.checkins.some((item) => item.day === challenge.currentDay);
  if (exists) {
    throw new Error("今日已经提交过打卡。");
  }

  const checkin = {
    day: challenge.currentDay,
    status: "pending",
    votes: 0,
    proof,
  };

  challenge.checkins.push(checkin);
  state.logs.unshift(
    `${challenge.title} 第 ${challenge.currentDay} 天已提交打卡，等待 7 名陌生监督者审核。`,
  );
  return checkin;
}

function completeChallenge(state, challenge) {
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
    `${challenge.title} 已完成，进入 48 小时申诉期；系统已返还 ${settlement.refund.toFixed(2)} 元。`,
  );
}

function approveCheckin(state, challengeId) {
  const challenge = findChallenge(state, challengeId);

  if (!challenge) {
    throw new Error("挑战不存在。");
  }

  const checkin = challenge.checkins.find((item) => item.day === challenge.currentDay);
  if (!checkin || checkin.status !== "pending") {
    throw new Error("当前没有待审核打卡。");
  }

  checkin.status = "passed";
  checkin.votes = 5;
  challenge.passedDays += 1;
  state.logs.unshift(`${challenge.title} 第 ${challenge.currentDay} 天获得 5/7 票通过。`);

  if (challenge.passedDays >= challenge.days) {
    completeChallenge(state, challenge);
  } else {
    challenge.currentDay += 1;
  }

  return checkin;
}

function voteLabel(type) {
  return { pass: "通过", reject: "不通过", need: "需补充" }[type];
}

function voteReview(state, reviewId, body) {
  const review = state.reviews.find((item) => item.id === reviewId);
  const type = safeText(body.type);
  const comment = safeText(body.comment);

  if (!review) {
    throw new Error("监督任务不存在。");
  }

  if (!["pass", "reject", "need"].includes(type)) {
    throw new Error("投票类型无效。");
  }

  review.votes[type] += 1;
  state.user.points += 6;
  state.user.trust = Math.min(100, state.user.trust + 1);
  state.logs.unshift(
    `你完成了 ${review.title} 的匿名监督，投票为“${voteLabel(type)}”${comment ? `，留言：“${comment}”` : ""}。`,
  );

  const totalVotes = review.votes.pass + review.votes.reject + review.votes.need;
  if (totalVotes >= 7 || review.votes.pass >= 5) {
    state.reviews = state.reviews.filter((item) => item.id !== reviewId);
    state.logs.unshift(`${review.title} 已完成 7 人审核流程，结果进入 48 小时申诉期。`);
  }

  return review;
}

function seedReviewTask(state) {
  const id = Date.now();
  const titles = ["番茄钟学习", "晚间拉伸", "论文阅读", "戒短视频"];
  const title = titles[id % titles.length];
  const review = {
    id: `rv_${id}`,
    owner: `匿名挑战者 ${String(id).slice(-3)}`,
    title,
    day: 1 + (id % 9),
    proof: "提交了文字说明和图片证明，请按照挑战要求判断是否达成。",
    votes: { pass: 2, reject: 0, need: 1 },
  };

  state.reviews.unshift(review);
  state.logs.unshift(`系统为你分配了新的监督任务：${title}。`);
  return review;
}

function topUpBalance(state, body) {
  const amount = Number(body.amount || 20);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000) {
    throw new Error("充值金额无效。");
  }

  state.user.balance += amount;
  state.logs.unshift(`演示账户模拟充值 ${amount} 元。`);
  return { amount };
}

async function handleApi(request, response, pathname) {
  if (request.method === "OPTIONS") {
    sendJson(response, 204, {});
    return;
  }

  if (request.method === "GET" && pathname === "/api/health") {
    sendJson(response, 200, { ok: true, name: "EffiChain API" });
    return;
  }

  if (request.method === "GET" && pathname === "/api/state") {
    sendJson(response, 200, readState());
    return;
  }

  let state = readState();
  const body = request.method === "POST" ? await readBody(request) : {};

  try {
    if (request.method === "POST" && pathname === "/api/challenges") {
      createChallenge(state, body);
      writeState(state);
      sendJson(response, 201, state);
      return;
    }

    let match = pathname.match(/^\/api\/challenges\/([^/]+)\/checkins$/);
    if (request.method === "POST" && match) {
      submitCheckin(state, match[1], body);
      writeState(state);
      sendJson(response, 201, state);
      return;
    }

    match = pathname.match(/^\/api\/challenges\/([^/]+)\/approve$/);
    if (request.method === "POST" && match) {
      approveCheckin(state, match[1]);
      writeState(state);
      sendJson(response, 200, state);
      return;
    }

    match = pathname.match(/^\/api\/reviews\/([^/]+)\/vote$/);
    if (request.method === "POST" && match) {
      voteReview(state, match[1], body);
      writeState(state);
      sendJson(response, 200, state);
      return;
    }

    if (request.method === "POST" && pathname === "/api/reviews/seed") {
      seedReviewTask(state);
      writeState(state);
      sendJson(response, 201, state);
      return;
    }

    if (request.method === "POST" && pathname === "/api/wallet/top-up") {
      topUpBalance(state, body);
      writeState(state);
      sendJson(response, 200, state);
      return;
    }

    if (request.method === "POST" && pathname === "/api/reset") {
      state = clone(seedState);
      writeState(state);
      sendJson(response, 200, state);
      return;
    }

    sendError(response, 404, "API route not found.");
  } catch (error) {
    sendError(response, 400, error.message);
  }
}

function serveStatic(response, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(ROOT, decodeURIComponent(requested)));

  if (!filePath.startsWith(ROOT)) {
    sendError(response, 403, "Forbidden.");
    return;
  }

  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    sendError(response, 404, "File not found.");
    return;
  }

  const ext = path.extname(filePath);
  response.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
  });
  fs.createReadStream(filePath).pipe(response);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url.pathname);
      return;
    }

    serveStatic(response, url.pathname);
  } catch (error) {
    sendError(response, 500, error.message);
  }
});

ensureDatabase();
server.listen(PORT, () => {
  console.log(`EffiChain running at http://localhost:${PORT}`);
});
