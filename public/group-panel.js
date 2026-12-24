const $ = id => document.getElementById(id);
const node = (tag, text, className = "") => {
  const item = document.createElement(tag);
  item.textContent = text;
  item.className = className;
  return item;
};
const roles = {
  creator: "Owner", administrator: "Admin", member: "Member", restricted: "Restricted",
  left: "Left", kicked: "Removed", unknown: "Not scanned yet", unavailable: "Unavailable",
};
const actions = { delete:"Delete current message", mute:"Mute for 1 hour", ban:"Ban sender" };
export const groupName = g => g.title || "Group " + g.chat_id;

export function choice(value, name, checked, detail) {
  const label = node("label", "", "choice");
  const input = node("input", "");
  input.type = "checkbox";
  input.value = value;
  input.checked = Boolean(checked);
  const title = node("span", name);
  title.append(node("small", detail));
  label.append(input, title);
  return label;
}

export function groupPanel({ api, action, notice, canLeave, show, markDirty, access, revealSelection }) {
  let state, group, mode, scanning = false;
  const selected = () => Array.from($("speakers").querySelectorAll("input:checked"), el => el.value);
  const membership = bot => state.memberships.find(b => b.chat_id === group.chat_id && b.bot_id === bot);
  const participates = (m, g) => m.shared_groups.includes(String(g.chat_id));
  const currentMode = g => g.turns ? "auto" : state.muses.some(m => participates(m, g)) ? "context" : "solo";
  const checkedActions = () => Array.from($("guardActions").querySelectorAll("input:checked"), el => el.value);

  function view(name) {
    for (const tab of $("groupTabs").children) tab.setAttribute("aria-pressed", String(tab.dataset.view === name));
    for (const section of document.querySelectorAll("[data-group]")) section.hidden = section.dataset.group !== name;
    if (name === "guard") loadLog();
  }
  for (const tab of $("groupTabs").children) tab.onclick = () => view(tab.dataset.view);
  $("editRules").onclick = () => { view("rules"); $("groupRules").focus(); };
  $("groupPrompt").oninput = $("groupRules").oninput = markDirty;
  $("ruleTemplate").onclick = () => {
    if ($("groupRules").value && !confirm("Replace the current group rules?")) return;
    $("groupRules").value = "Normal discussion and sharing relevant links are allowed. Obvious fake-order or gambling promotions may be deleted. Do not punish a message just for containing a link, quoting an ad, or reporting someone else. If unsure, leave it for a human to judge.";
    markDirty();
  };

  async function loadLog() {
    const log = $("modLog");
    const loading = node("p", "Loading recent actions…");
    log.replaceChildren(loading);
    $("loadLog").disabled = true;
    let entries;
    try {
      const result = await api("moderation-log", { chat_id: group.chat_id });
      entries = result.entries;
    } catch (error) {
      loading.className = "error";
      loading.textContent = "Failed to load the log; refresh to retry. " + error.message;
      return;
    } finally {
      if (loading.isConnected) $("loadLog").disabled = false;
    }
    if (!loading.isConnected) return;
    const statuses = { success:"Done", failed:"Failed", unknown:"Unconfirmed" };
    log.replaceChildren(...entries.map(item => {
      const line = node("article", "");
      line.append(node("b", [item.muse_name, actions[item.action], statuses[item.outcome]].join(" · ")),
        node("small", [new Date(item.created*1000).toLocaleString("en-US"), "Target user " + item.user_id,
          item.actor_id && "Ordered by " + item.actor_id, (item.actor_id ? "Command " : "Message ") + item.message_id,
          item.target_message_id && "Target message " + item.target_message_id].filter(Boolean).join(" · ")),
        node("p", item.reason));
      return line;
    }));
    if (!entries.length) log.append(node("p", "No actions recorded for this group yet."));
  }
  $("loadLog").onclick = loadLog;

  function renderActions(active) {
    const muse = state.muses.find(m => m.id === $("moderator").value);
    $("guardOptions").hidden = !muse;
    $("guardActions").replaceChildren();
    if (!muse) { $("banWarning").hidden = true; return; }
    const rights = membership(muse.bot_id);
    for (const [key, name] of Object.entries(actions)) {
      const missing = key === "delete" ? !rights?.can_delete && "Needs delete-message permission" :
        key === "mute" && group.chat_type !== "supergroup" ? "Supergroups only" :
        !rights?.can_restrict && "Needs restrict-members permission";
      const label = choice(key, name, !missing && active.includes(key), missing || "Telegram permission granted");
      label.querySelector("input").disabled = Boolean(missing);
      $("guardActions").append(label);
    }
    $("banWarning").hidden = !checkedActions().includes("ban");
  }
  function renderGuard(id, active) {
    const full = mode !== "solo" && $("reading").value === "all";
    const select = $("moderator");
    select.replaceChildren(new Option("Smart moderation off", ""));
    const ids = selected();
    for (const m of state.muses) {
      const info = membership(m.bot_id);
      const reason = !full ? "All group messages not enabled" : !ids.includes(m.id) ? "Not in this group" :
        !info?.can_send || !info.read_all || !(info.can_delete || info.can_restrict) ? "Missing admin permissions" : "";
      const bot = state.channels.find(c => c.id === m.bot_id);
      const option = new Option(m.name + " · @" + bot.username + (reason ? " · " + reason : ""), m.id);
      option.disabled = Boolean(reason);
      select.add(option);
    }
    select.value = id || "";
    $("guardHint").textContent = !full ? "First choose free-form replies or auto discussion under “Replies & permissions” and enable all group messages." :
      "Choose an admin who participates in this group. After granting permissions, refresh them and spell out the handling conditions under “Prompt & group rules”.";
    renderActions(active);
  }
  $("moderator").onchange = () => { renderActions([]); markDirty(); };
  $("guardActions").onchange = () => { $("banWarning").hidden = !checkedActions().includes("ban"); markDirty(); };

  function preview() {
    const ids = selected();
    const members = state.muses.filter(m => ids.includes(m.id));
    $("participants").hidden = mode === "solo";
    $("discussion").hidden = mode !== "auto";
    const full = $("reading").value === "all";
    $("readInfo").textContent = full
      ? "At least one bot must be an admin, or have privacy mode off and rejoin the group. The latest 20 readable group messages in the same topic are kept as context, looking back at most 6 hours. Regular messages also wake assistants, who may choose not to speak. Bots outside the bridge also need Telegram to deliver their messages."
      : "Triggers only when a bot is mentioned or replied to. Other members' everyday chat is not added to the context.";
    for (const button of $("modes").children) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    $("sequence").replaceChildren();
    if (mode === "auto" && members.length >= 2) {
      for (let i = 0; i < Number($("turns").value); i++) {
        if (i) $("sequence").append(node("span", "→"));
        $("sequence").append(node("b", members[i % members.length].name));
      }
    }
    let hint = "Users in the group still need to @ or reply to a bot.";
    if (mode !== "solo" && members.length < (mode === "auto" ? 2 : 1)) hint = mode === "auto" ? "Select at least two assistants." : "Select participating assistants.";
    else if (mode !== "solo" && full && !members.some(m => membership(m.bot_id)?.read_all && membership(m.bot_id)?.can_send)) hint = "No participant can yet read regular group messages and post; grant permissions, then refresh.";
    else if (mode === "auto" && members.some(m => !membership(m.bot_id)?.can_send)) hint = "Refresh permissions first to confirm every participant can post.";
    else if (mode !== "solo" && full) hint = "No @ needed; regular messages also use Muse quota.";
    if (group.turns || group.full_chat) hint += " Saving cancels reply tasks that haven't been sent yet.";
    $("groupHint").textContent = hint;
    renderGuard($("moderator").value, checkedActions());
  }

  function renderRights() {
    $("botRights").replaceChildren();
    for (const bot of state.channels) {
      const info = membership(bot.id);
      const row = node("div", "", "rightRow");
      const title = node("b", "@" + bot.username);
      title.append(node("small", roles[info?.status] || "Membership unconfirmed"));
      const tags = node("div", "", "tags");
      if (info?.can_send != null && !["left", "kicked"].includes(info.status)) {
        for (const [key, yes, no] of [["can_send","Can post","Muted"],["can_photo","Photos","No photos"],
          ["can_document","Documents","No documents"],["read_all","Reads all messages","Privacy mode"]]) {
          tags.append(node("span", info[key] ? yes : no, info[key] ? "allowed" : ""));
        }
        if (info.can_delete) tags.append(node("span", "Can delete messages", "allowed"));
        if (info.can_restrict) tags.append(node("span", "Can restrict members", "allowed"));
      } else tags.append(node("small", info?.status === "unavailable" ? "Check membership status" : "No permission data yet"));
      row.append(title, tags, node("small", info?.checked ? new Date(info.checked * 1000).toLocaleString("en-US",
        { month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit" }) : "Not refreshed yet"));
      $("botRights").append(row);
    }
    if (!state.channels.length) $("botRights").textContent = "Connect a Telegram bot first.";
  }

  function renderMembers() {
    $("speakers").replaceChildren();
    for (const m of state.muses) {
      const bot = state.channels.find(c => c.id === m.bot_id);
      const unavailable = !m.enabled ? "Paused" : m.groups_mode === "off" ? "Groups off" :
        m.groups.length && !m.groups.includes(String(group.chat_id)) ? "Not enabled for this group" : "";
      const label = choice(m.id, m.name, !unavailable && participates(m, group),
        "@" + bot.username + " · " + (unavailable || (m.groups_mode === "list" ? "Allowlist only" : "Available to whole group")));
      label.querySelector("input").disabled = Boolean(unavailable);
      const row = node("div", "", "member");
      row.append(label);
      if (unavailable) {
        const link = node("button", "Adjust access", "link");
        link.onclick = () => access(m);
        row.append(link);
      }
      $("speakers").append(row);
    }
    if (!state.muses.length) $("speakers").textContent = "Create a Muse first.";
  }

  function open(g) {
    const hadFocus = $("chatList").contains(document.activeElement);
    group = g;
    show(state);
    $("chatCount").textContent = state.groups.length;
    $("chatList").replaceChildren(...state.groups.map(item => {
      const button = node("button", "");
      const title = node("span", groupName(item));
      const summary = { solo:"Reply independently", context:item.full_chat ? "Free-form replies" : "See each other's replies", auto:"Auto discussion" }[currentMode(item)];
      title.append(node("small", summary + (item.moderator_id ? " · Moderator set" : "")));
      button.append(title);
      button.setAttribute("aria-current", String(item === g));
      button.onclick = () => { if (!scanning && item !== group && canLeave()) open(item); };
      return button;
    }));
    revealSelection($("chatList"), hadFocus);
    $("emptyGroups").hidden = Boolean(g);
    $("groupDetail").hidden = $("saveGroup").hidden = !g;
    $("findHelp").open = !g;
    $("scanCommands").replaceChildren(...state.channels.filter(c => c.connected).map(c => {
      const command = "/muse_scan@" + c.username;
      const button = node("button", command);
      button.onclick = async () => {
        try { await navigator.clipboard.writeText(command); notice("Command copied"); }
        catch { notice("Copy the command manually"); }
      };
      return button;
    }));
    if (!g) return;
    $("chatTitle").textContent = groupName(g);
    $("chatId").textContent = (g.chat_type === "supergroup" ? "Supergroup" : "Group") + " · ID " + g.chat_id;
    $("groupPrompt").value = g.prompt || "";
    $("groupRules").value = g.rules || "";
    $("modLog").replaceChildren();
    $("turns").value = g.turns || 3;
    mode = currentMode(g);
    $("reading").value = g.full_chat || mode === "solo" ? "all" : "direct";
    renderRights();
    renderMembers();
    preview();
    renderGuard(g.moderator_id, g.actions || []);
    if (!$("guard").hidden) loadLog();
  }

  async function reload(id) {
    state = await api("state");
    open(state.groups.find(g => g.chat_id === id) || state.groups[0]);
  }
  action("myGroups", async () => {
    if (!$("groupPage").hidden || !canLeave()) return;
    await reload(group?.chat_id);
  });
  for (const button of $("modes").children) button.onclick = () => {
    if (mode === button.dataset.mode) return;
    mode = button.dataset.mode;
    markDirty();
    preview();
  };
  $("speakers").onchange = $("turns").onchange = $("reading").onchange = () => { markDirty(); preview(); };

  async function scan(id) {
    if (scanning || !canLeave()) return;
    scanning = true;
    const status = $("scanStatus");
    status.hidden = false;
    status.textContent = "Checking connected bots…";
    const locked = ["groupDetail","manualGroup","myMuses","bots","scan","startScan"];
    for (const key of locked) $(key).inert = true;
    try {
      const latest = await api("state");
      const bots = latest.channels.filter(c => c.connected);
      if (!bots.length) { status.textContent = "Connect a Telegram bot first."; return; }
      const ids = id ? [id] : latest.groups.map(g => g.chat_id);
      let done = 0, failures = 0;
      const found = new Set();
      await Promise.all(bots.map(async bot => {
        if (!id) {
          try { await api("scan", { bot_id: bot.id }); }
          catch { failures++; }
        }
        for (const chat_id of ids) {
          try {
            const result = await api("probe", { chat_id, bot_id: bot.id });
            if (result.found) found.add(chat_id);
          } catch { failures++; }
          status.textContent = "Checking bot permissions · " + (++done) + " / " + (bots.length * ids.length);
        }
      }));
      await reload(id ?? group?.chat_id);
      status.textContent = (ids.length ? "Confirmed membership in " + found.size + " group(s)." : "No group records yet; send the identification command below in the group.") +
        (failures ? " " + failures + " check(s) failed; verify the bot bindings and retry." : "");
    } catch (error) {
      status.textContent = "Group scan didn't finish; please scan again.";
      throw error;
    } finally {
      for (const key of locked) $(key).inert = false;
      scanning = false;
    }
  }
  action("scan", () => scan());
  action("startScan", () => scan());
  action("refreshGroup", () => scan(group.chat_id));
  action("manualGroup", () => scan(Number($("manualId").value)), "submit");

  action("saveGroup", async () => {
    const participants = mode === "solo" ? [] : selected();
    if (mode !== "solo" && participants.length < (mode === "auto" ? 2 : 1)) {
      view("chat");
      const next = $("speakers").querySelector("input:enabled:not(:checked),button");
      (next || $("reading")).focus();
      throw new Error(participants.length ? "Discussion needs at least two assistants" : "Select participating assistants");
    }
    const turns = mode === "auto" ? Number($("turns").value) : 0;
    const full_chat = mode !== "solo" && $("reading").value === "all";
    const prompt = $("groupPrompt").value, rules = $("groupRules").value;
    const moderator_id = $("moderator").value || null;
    const actions = checkedActions();
    if (moderator_id && (!full_chat || !participants.includes(moderator_id))) {
      view("guard");
      $("moderator").focus();
      throw new Error("The moderator assistant must participate in all group messages; adjust participants or turn off smart moderation");
    }
    if (moderator_id && !rules.trim()) {
      $("editRules").click();
      throw new Error("Spell out the group rules and handling first");
    }
    if (moderator_id && !actions.length) {
      view("guard");
      ($("guardActions").querySelector("input:enabled") || $("moderator")).focus();
      throw new Error("Select moderator actions or turn off smart moderation");
    }
    if (actions.includes("ban") && (moderator_id !== group.moderator_id || !group.actions.includes("ban")) &&
        !confirm("Allow this Muse to ban senders on its own? In a supergroup this also clears that member's message history and cannot be undone.")) return;
    await api("group", { chat_id: group.chat_id, turns, participants, full_chat, prompt, rules, moderator_id, actions });
    await reload(group.chat_id);
    notice("Group settings saved");
  });
  $("applyGroup").onclick = () => $("saveGroup").click();
}
