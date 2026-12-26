// ===================== Bot Teddy Packs - בסיס =====================
const {
  Client, GatewayIntentBits, Partials,
  EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder,
  StringSelectMenuBuilder, UserSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle,
  PermissionFlagsBits, MessageFlags, ChannelType, AuditLogEvent,
} = require('discord.js');

// ---------- הגדרות ----------
const TOKEN = process.env.TOKEN;
const COLOR = 0xff0033; // אדום Teddy Packs

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildInvites,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember],
});
client.setMaxListeners(50);

client.once('clientReady', () => {
  console.log(`✅ ${client.user.tag} מחובר ועובד!`);
});

// בדיקה שהבוט חי
client.on('messageCreate', (msg) => {
  if (msg.author.bot || !msg.guild) return;
  if (msg.content === '!ping') msg.reply('🏓 פונג! הבוט חי.');
});

// הגנה מקריסות
process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e));
process.on('uncaughtException', (e) => console.error('uncaughtException:', e));

// שרת קטן בשביל Render
require('http').createServer((req, res) => res.end('Bot Teddy Packs online')).listen(process.env.PORT || 3000);

client.login(TOKEN);
// ===================== מערכת טיקטים =====================
// ---------- הגדרות (למלא!) ----------
const TICKETS_CATEGORY_ID   = '1586479234497380514';
const APPLY_CATEGORY_ID     = '1586481376532627568';
const TICKET_STAFF_ROLE_ID  = '1538852347269218482';
const HIGH_STAFF_ROLE_ID    = '1586474794784919725';
// ------------------------------------

const TICKET_TYPES = [
  { id: 'general',   emoji: '🟢', label: 'שאלות כלליות', desc: 'שאלה כללית לצוות',                   apply: false },
  { id: 'other',     emoji: '⚪', label: 'אחר',          desc: 'כל שאלה אחרת',                       apply: false },
  { id: 'complaint', emoji: '🔴', label: 'תלונה',        desc: 'תלונה על כל מוצצי הזין בישראל',      apply: false },
  { id: 'apply',     emoji: '📋', label: 'בחינה לצוות',  desc: 'בחינה להיות חלק ממוצצי הזין בישראל', apply: true },
];

const ticketAutoClose = new Map(); // channelId -> { timeout, openerId }

function ticketMenuRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('ticket_select').setPlaceholder('בחר/י נושא לפנייה...')
      .addOptions(TICKET_TYPES.map((t) => ({ label: t.label, value: t.id, description: t.desc, emoji: t.emoji }))),
  );
}
function ticketInfo(ch) {
  if (!ch.topic || !ch.topic.startsWith('ticket:')) return null;
  const [, userId, type] = ch.topic.split(':');
  return { userId, type, t: TICKET_TYPES.find((x) => x.id === type) };
}
function canHandle(member, apply) {
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (apply) return member.roles.cache.has(HIGH_STAFF_ROLE_ID);
  return member.roles.cache.hasAny(TICKET_STAFF_ROLE_ID, HIGH_STAFF_ROLE_ID);
}
function managePanel() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket_close').setLabel('סגירה').setEmoji('🔒').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('ticket_remind').setLabel('תזכורת בפרטי').setEmoji('🔔').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('ticket_time').setLabel('זמן תגובה').setEmoji('⏱️').setStyle(ButtonStyle.Secondary),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket_add').setLabel('הוסף אדם').setEmoji('➕').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('ticket_remove').setLabel('הסר אדם').setEmoji('➖').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('ticket_rename').setLabel('שינוי שם').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
    ),
  ];
}
function clearAutoClose(channelId) {
  const a = ticketAutoClose.get(channelId);
  if (a) { clearTimeout(a.timeout); ticketAutoClose.delete(channelId); }
}

// !panel – שליחת פאנל הטיקטים (אדמין)
client.on('messageCreate', async (msg) => {
  if (msg.author.bot || !msg.guild || msg.content !== '!panel') return;
  if (!msg.member.permissions.has(PermissionFlagsBits.Administrator)) return;
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle('🎫 פתיחת פנייה | Support')
    .setDescription([
      'צריך עזרה? בחר/י את סוג הפנייה מהתפריט למטה, וייפתח לך חדר אישי. 🧸',
      '',
      ...TICKET_TYPES.map((t) => `${t.emoji} **${t.label}** · ${t.desc}`),
    ].join('\n'))
    .setFooter({ text: msg.guild.name, iconURL: msg.guild.iconURL() || undefined });
  await msg.channel.send({ embeds: [embed], components: [ticketMenuRow()] });
  msg.delete().catch(() => {});
});

// איפוס טיימר סגירה אוטומטית כשהפותח כותב
client.on('messageCreate', (msg) => {
  if (msg.author.bot || !msg.guild) return;
  const a = ticketAutoClose.get(msg.channel.id);
  if (a && msg.author.id === a.openerId) {
    clearAutoClose(msg.channel.id);
    msg.channel.send('✅ התקבלה תגובה, הסגירה האוטומטית בוטלה.').catch(() => {});
  }
});

client.on('interactionCreate', async (i) => {
  try {
    // ----- בחירת נושא מהתפריט -----
    if (i.isStringSelectMenu() && i.customId === 'ticket_select') {
      const type = i.values[0];
      const t = TICKET_TYPES.find((x) => x.id === type);
      i.message.edit({ components: [ticketMenuRow()] }).catch(() => {});
      if (!t) return i.reply({ content: '❌ נושא לא תקין.', flags: MessageFlags.Ephemeral });

      const existing = i.guild.channels.cache.find((c) => c.topic === `ticket:${i.user.id}:${type}`);
      if (existing) return i.reply({ content: `❌ כבר יש לך פנייה פתוחה מסוג זה: ${existing}`, flags: MessageFlags.Ephemeral });

      await i.deferReply({ flags: MessageFlags.Ephemeral });
      const view = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles];
      const overwrites = [
        { id: i.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: i.user.id, allow: view },
        { id: client.user.id, allow: [...view, PermissionFlagsBits.ManageChannels] },
      ];
      if (i.guild.roles.cache.has(HIGH_STAFF_ROLE_ID)) overwrites.push({ id: HIGH_STAFF_ROLE_ID, allow: view });
      if (!t.apply && i.guild.roles.cache.has(TICKET_STAFF_ROLE_ID)) overwrites.push({ id: TICKET_STAFF_ROLE_ID, allow: view });

      const ch = await i.guild.channels.create({
        name: `${t.id}-${i.user.username}`.slice(0, 90),
        type: ChannelType.GuildText,
        parent: t.apply ? APPLY_CATEGORY_ID : TICKETS_CATEGORY_ID,
        topic: `ticket:${i.user.id}:${type}`,
        permissionOverwrites: overwrites,
      });

      const desc = t.apply ? 'יש להמתין להנהלה שתבחן אותך למוצצי זין' : 'יש להמתין לצוות שיעזור לך';
      const embed = new EmbedBuilder().setColor(COLOR).setTitle('שלום רב')
        .setDescription(`${i.user}\n\n${desc}`).setTimestamp();
      const btns = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket_claim').setLabel('לקיחת פנייה').setEmoji('🙌').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('ticket_close').setLabel('סגירת פנייה').setEmoji('🔒').setStyle(ButtonStyle.Danger),
      );
      const ping = t.apply
        ? (i.guild.roles.cache.has(HIGH_STAFF_ROLE_ID) ? `<@&${HIGH_STAFF_ROLE_ID}>` : '')
        : (i.guild.roles.cache.has(TICKET_STAFF_ROLE_ID) ? `<@&${TICKET_STAFF_ROLE_ID}>` : '');
      await ch.send({ content: `${i.user} ${ping}`, embeds: [embed], components: [btns] });
      return i.editReply(`✅ הפנייה נפתחה: ${ch}`);
    }

    if (i.isButton() && i.customId === 'ticket_claim') {
      const info = ticketInfo(i.channel);
      if (!canHandle(i.member, info && info.t && info.t.apply)) {
        return i.reply({ content: '❌ אין לך הרשאה לטפל בפנייה הזאת.', flags: MessageFlags.Ephemeral });
      }
      await i.reply({ embeds: [new EmbedBuilder().setColor(0x57f287).setDescription(`🙌 הפנייה נלקחה על ידי ${i.user}`)] });
      await i.channel.send({ content: '🛠️ **פאנל ניהול הפנייה:**', components: managePanel() });
      return;
    }

    if (i.isButton() && i.customId === 'ticket_close') {
      const info = ticketInfo(i.channel);
      if (!canHandle(i.member, info && info.t && info.t.apply)) {
        return i.reply({ content: '❌ אין לך הרשאה לסגור פנייה זו.', flags: MessageFlags.Ephemeral });
      }
      const confirm = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket_close_yes').setLabel('כן, סגור').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('ticket_close_no').setLabel('ביטול').setStyle(ButtonStyle.Secondary),
      );
      return i.reply({ content: '⚠️ לסגור את הפנייה? החדר יימחק.', components: [confirm], flags: MessageFlags.Ephemeral });
    }
    if (i.isButton() && i.customId === 'ticket_close_no') return i.update({ content: '❎ בוטל.', components: [] });
    if (i.isButton() && i.customId === 'ticket_close_yes') {
      clearAutoClose(i.channel.id);
      await i.update({ content: '🔒 סוגר את הפנייה בעוד 5 שניות...', components: [] });
      setTimeout(() => i.channel.delete().catch(() => {}), 5000);
      return;
    }

    if (i.isButton() && i.customId === 'ticket_remind') {
      const info = ticketInfo(i.channel);
      if (!info) return i.reply({ content: '❌ זה לא חדר פנייה.', flags: MessageFlags.Ephemeral });
      const member = await i.guild.members.fetch(info.userId).catch(() => null);
      if (!member) return i.reply({ content: '❌ פותח הפנייה לא נמצא.', flags: MessageFlags.Ephemeral });
      await member.send(`🔔 תזכורת: יש פנייה פתוחה שלך בשרת **${i.guild.name}**. אנא היכנס/י והשב/י לצוות.`).catch(() => {});
      return i.reply({ content: `✅ נשלחה תזכורת בפרטי ל-${member}.`, flags: MessageFlags.Ephemeral });
    }

    if (i.isButton() && i.customId === 'ticket_time') {
      const info = ticketInfo(i.channel);
      if (!canHandle(i.member, info && info.t && info.t.apply)) return i.reply({ content: '❌ אין לך הרשאה.', flags: MessageFlags.Ephemeral });
      const modal = new ModalBuilder().setCustomId('ticket_time_modal').setTitle('זמן תגובה (סגירה אוטומטית)');
      modal.addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('minutes').setLabel('תוך כמה דקות לסגור אם אין תגובה?')
          .setStyle(TextInputStyle.Short).setPlaceholder('למשל 10').setRequired(true)));
      return i.showModal(modal);
    }
    if (i.isModalSubmit() && i.customId === 'ticket_time_modal') {
      const info = ticketInfo(i.channel);
      if (!info) return i.reply({ content: '❌ זה לא חדר פנייה.', flags: MessageFlags.Ephemeral });
      const mins = parseInt(i.fields.getTextInputValue('minutes'), 10);
      if (Number.isNaN(mins) || mins < 1 || mins > 1440) {
        return i.reply({ content: '❌ יש להזין מספר דקות בין 1 ל-1440.', flags: MessageFlags.Ephemeral });
      }
      clearAutoClose(i.channel.id);
      const channel = i.channel;
      const timeout = setTimeout(async () => {
        ticketAutoClose.delete(channel.id);
        await channel.send('⏱️ לא התקבלה תגובה בזמן שהוגדר. הפנייה נסגרת...').catch(() => {});
        setTimeout(() => channel.delete().catch(() => {}), 4000);
      }, mins * 60000);
      ticketAutoClose.set(channel.id, { timeout, openerId: info.userId });
      return i.reply({ content: `⏱️ אם לא תהיה תגובה מהפותח תוך **${mins}** דקות, הפנייה תיסגר אוטומטית.` });
    }

    if (i.isButton() && i.customId === 'ticket_add') {
      const info = ticketInfo(i.channel);
      if (!canHandle(i.member, info && info.t && info.t.apply)) return i.reply({ content: '❌ אין לך הרשאה.', flags: MessageFlags.Ephemeral });
      const menu = new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder().setCustomId('ticket_add_select').setPlaceholder('בחר אדם להוספה'));
      return i.reply({ content: 'את מי להוסיף לפנייה?', components: [menu], flags: MessageFlags.Ephemeral });
    }
    if (i.isUserSelectMenu() && i.customId === 'ticket_add_select') {
      const uid = i.values[0];
      await i.channel.permissionOverwrites.edit(uid, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
      return i.update({ content: `✅ <@${uid}> נוסף לפנייה.`, components: [] });
    }

    if (i.isButton() && i.customId === 'ticket_remove') {
      const info = ticketInfo(i.channel);
      if (!canHandle(i.member, info && info.t && info.t.apply)) return i.reply({ content: '❌ אין לך הרשאה.', flags: MessageFlags.Ephemeral });
      const menu = new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder().setCustomId('ticket_remove_select').setPlaceholder('בחר אדם להסרה'));
      return i.reply({ content: 'את מי להסיר מהפנייה?', components: [menu], flags: MessageFlags.Ephemeral });
    }
    if (i.isUserSelectMenu() && i.customId === 'ticket_remove_select') {
      const uid = i.values[0];
      await i.channel.permissionOverwrites.delete(uid).catch(() => {});
      return i.update({ content: `✅ <@${uid}> הוסר מהפנייה.`, components: [] });
    }

    if (i.isButton() && i.customId === 'ticket_rename') {
      const info = ticketInfo(i.channel);
      if (!canHandle(i.member, info && info.t && info.t.apply)) return i.reply({ content: '❌ אין לך הרשאה.', flags: MessageFlags.Ephemeral });
      const modal = new ModalBuilder().setCustomId('ticket_rename_modal').setTitle('שינוי שם הפנייה');
      modal.addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('name').setLabel('שם חדש לחדר').setStyle(TextInputStyle.Short).setRequired(true)));
      return i.showModal(modal);
    }
    if (i.isModalSubmit() && i.customId === 'ticket_rename_modal') {
      const name = i.fields.getTextInputValue('name').slice(0, 90);
      await i.channel.setName(name).catch(() => {});
      return i.reply({ content: `✏️ שם הפנייה שונה ל-**${name}**.`, flags: MessageFlags.Ephemeral });
    }
  } catch (err) {
    console.error('ticket error', err.message);
    if (!i.replied && !i.deferred) i.reply({ content: `❌ ${err.message}`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
});
// ===================== /clear =====================
client.on('interactionCreate', async (i) => {
  if (!i.isChatInputCommand() || i.commandName !== 'clear') return;

  const isManagement =
    i.member.permissions.has(PermissionFlagsBits.Administrator) ||
    i.member.roles.cache.has(HIGH_STAFF_ROLE_ID);

  if (!isManagement) {
    return i.reply({ content: '❌ הפקודה הזאת מיועדת להנהלה בלבד.', flags: MessageFlags.Ephemeral });
  }

  const botMember = await i.guild.members.fetchMe();
  if (!i.channel.permissionsFor(botMember).has(PermissionFlagsBits.ManageMessages)) {
    return i.reply({ content: '❌ לבוט אין הרשאת "ניהול הודעות" בחדר הזה. תן לרול של הבוט את ההרשאה הזו ונסה שוב.', flags: MessageFlags.Ephemeral });
  }

  await i.deferReply({ flags: MessageFlags.Ephemeral });

  const amount = i.options.getInteger('amount');
  let total = 0;

  try {
    for (let loop = 0; loop < 40; loop++) {
      const fetched = await i.channel.messages.fetch({ limit: 100 });
      if (fetched.size === 0) break;

      const deleted = await i.channel.bulkDelete(fetched, true);
      total += deleted.size;

      if (amount && total >= amount) break;
      if (deleted.size < fetched.size) break;
    }

    return i.editReply({
      content: `🧹 נמחקו **${total}** הודעות${amount ? '' : ' (הכל שאפשר למחוק בבולק)'}.` +
        (total === 0 ? '\n⚠️ ייתכן שכל ההודעות בחדר ישנות מ-14 יום — אותן אי אפשר למחוק עם הפקודה הזו.' : ''),
    });
  } catch (err) {
    console.error('clear error:', err);
    return i.editReply({ content: `❌ שגיאה: ${err.message}` });
  }
});
// ===================== /carorders =====================
const { AttachmentBuilder } = require('discord.js');

// אפשר להדביק כאן קישור לתמונה (למשל קישור מדיסקורד). אם ריק, הבוט ינסה את הקובץ carorders.png
const CARORDERS_IMAGE = '';

const CARORDERS_TEXT = [
  'amgone - קאסטום מרצדס',
  'amburbarrybike - תראה תשם',
  '211le - קאמארו קאסטום',
  '20xmax - קטנוע של הנודרים',
  '18ftahoe - מד"א נשר',
  '3gator - בימבה מד"א',
  'flatbed5 - צק סטאר',
  'f4rr - אופנוע',
  'evija - לוטוס קאסטום',
  'estancia - קאסטום',
  'duker - אופנוע',
  'dn12mx - ריוט',
  'cr250 - dirt bike',
  'cls19mafia - מרצדס קאסטום',
  'cbrr - אופנוע פצצה',
  'cb1000r - אופנוע פצצה',
  'cb500x - אופנוע פצצה',
  'can - באגי',
  'c6z06 - קורבט קאסטום',
  'bolide - בוגאטי קאסטום',
  'bmws - אופנוע',
  'gt17 - רכב דרקון',
  'gotaxi - מונית',
  'froggersl - מסוק קאסטום',
  'ltrstar - טרקטורון שטח',
  'lpi8004 - למבורגיני קאסטום',
  'lelam - המכונית הכי טובה שראיתי בנדר',
  'ksd - אופנוע קאסטום',
  'insurgentce - חייב לשנות דחוף',
  'hayabusa - זיכרונות',
  'gxa90 - סופרה קאסטום',
  'guts - משהו מטורף קאסטום אבל גיפ',
  'pgt322 - פורש קאסטום',
  'panamera21 - פנמרה קאסטום',
  'oycdefender - גיפ יפה',
  'ocnetrongt - איטרון קאסטום',
  'niko370z - 370z קאסטום',
  'koenig - קניגסג קאסטום',
  'mt09 - אופנוע',
  'msls - מרצדס קאסטום',
  'modelleo - טסלה',
  'mache - יאגואר קאסטום',
  'bmistralw16 - בוגאטי קאסטום',
  'avtr - קאסטום ויזן',
  'esc21 - קאדילק',
].join('\n');

client.once('clientReady', async () => {
  for (const guild of client.guilds.cache.values()) {
    await guild.commands.create({
      name: 'carorders',
      description: 'רשימת הרכבים של השרת',
      default_member_permissions: null,
    }).catch(console.error);
  }
  console.log('🚗 פקודת /carorders נרשמה');
});

client.on('interactionCreate', async (i) => {
  if (!i.isChatInputCommand() || i.commandName !== 'carorders') return;
  try {
    const embed = new EmbedBuilder()
      .setColor(COLOR)
      .setTitle('🚗 פקודות רכבי Fivem !')
      .setDescription(CARORDERS_TEXT)
      .setFooter({ text: i.guild.name, iconURL: i.guild.iconURL() || undefined });

    const files = [];
    if (CARORDERS_IMAGE) {
      embed.setImage(CARORDERS_IMAGE);
    } else {
      try {
        require('fs').accessSync('./carorders.png');
        files.push(new AttachmentBuilder('./carorders.png'));
        embed.setImage('attachment://carorders.png');
      } catch {}
    }

    return i.reply({ embeds: [embed], files });
  } catch (err) {
    console.error('carorders error', err.message);
    if (!i.replied && !i.deferred) i.reply({ content: `❌ ${err.message}`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
});
// ===================== /weapons =====================
const WEAPONS_TEXT = [
  "🔫 **Pistol Weapon's**",
  '/giveitem me weapon_pistol',
  '/giveitem me weapon_combatpistol',
  '/giveitem me weapon_pistol50',
  '/giveitem me weapon_microsmg',
  '/giveitem me weapon_smg_mk2',
  '/giveitem me weapon_combatpdw',
  '/giveitem me weapon_machinepistol',
  '',
  '💥 **ShotGun Weapon**',
  '',
  "🔪 **Rifle Weapon's**",
  '/giveitem me weapon_assaultrifle',
  '/giveitem me weapon_carbinerifle',
  '/giveitem me weapon_advancedrifle',
  '/giveitem me weapon_specialcarbine',
  '/giveitem me weapon_bullpuprifle',
  '/giveitem me weapon_compactrifle',
  '/giveitem me weapon_militaryrifle',
  '/giveitem me weapon_heavyrifle',
  '/giveitem me weapon_acticalrifle',
  '',
  "🎯 **Sniper Weapon's**",
  '/giveitem me weapon_sniperrifle',
  '/giveitem me weapon_heavysniper',
  '',
  '🗡️ **Melee**',
  '/giveitem me weapon_switchblade',
  '/giveitem me weapon_knife',
  '/giveitem me weapon_nightstick',
  '/giveitem me weapon_flashligh',
  '/giveitem me weapon_mac10',
  '/giveitem me weapon_bullpuprifle 2',
  '/giveitem me weapon_pistol50',
].join('\n');

client.once('clientReady', async () => {
  for (const guild of client.guilds.cache.values()) {
    await guild.commands.create({
      name: 'weapons',
      description: 'רשימת פקודות שיגור נשקים',
      default_member_permissions: null,
    }).catch(console.error);
  }
  console.log('🔫 פקודת /weapons נרשמה');
});

client.on('interactionCreate', async (i) => {
  if (!i.isChatInputCommand() || i.commandName !== 'weapons') return;
  try {
    const embed = new EmbedBuilder()
      .setColor(COLOR)
      .setTitle('🔫 פקודות שיגור נשקים Fivem !')
      .setDescription(WEAPONS_TEXT)
      .setFooter({ text: i.guild.name, iconURL: i.guild.iconURL() || undefined });
    return i.reply({ embeds: [embed] });
  } catch (err) {
    console.error('weapons error', err.message);
    if (!i.replied && !i.deferred) i.reply({ content: `❌ ${err.message}`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
});
// ===================== /ordersgamezone =====================
const GAMEZONE_TEXT = [
  '/scare ID = גיימסקר לשחקן',
  '/dvall = מחיקת רכבים כללית',
  '/bandit = הודעת משודדים',
  '/statpw = משחק מי כותב הכי מהר',
  '/forcerespawn [id] = ריספאון',
  '/clearinv [id] = לנקות אינוונטורי',
  '/CS [id] [כמות] = לתת למישהו עבודות שירות',
  '/smsg = (רק הנהלה יכולה לכתוב) ורק הצוות רואה את זה',
  '/CommunityService = הוצאה מעבודות שירות',
  '/tr [מספר] = לענות לריפורט של שחקן',
  '/reply_ID = לענות לקווסט של שחקן',
  '/a = הודעת צוות (רק צוות יכול לראות)',
  '/staff = הודעה לכל השרת',
  '/oldskin [id] = לשים לשחקן סקין',
  '/settrust [id] [כמות] = להעלות/להוריד טראסט',
  '/guses = משחק 1-1000',
  '/setjob [id] [job] [grade] = להביא למישהו עבודה',
  '/tpm = שיגור לכל מקום שסימנת במפה',
  '/heal = מעלה חיים + אוכל + מים עד הסוף',
  '/clearinv = מנקה את כל האייטמים מכל שחקן',
  '/nc = לעוף ב-NOCLIP',
  '/freeze = מקפיא את השחקן במקום',
  '/revive = מבצע החייאה לשחקן שמת',
  '/kill = להרוג שחקן בפקודה',
  '/bring = משגר שחקן אלייך',
  '/goto = משגר אותך לשחקן שברח',
  '/EVENT = מראה את כל פקודות האירועים',
  '/CAR = שיגור רכב',
  '/BAN = לשים באן לשחקן',
  '/fix = לתקן את הרכב',
  '/spec [id] = לצפות בשחקן',
  '/openinv [id] = להכנס לאינוונטורי של שחקן',
].join('\n');

client.once('clientReady', async () => {
  for (const guild of client.guilds.cache.values()) {
    await guild.commands.create({
      name: 'ordersgamezone',
      description: 'רשימת פקודות Game Zone',
      default_member_permissions: null,
    }).catch(console.error);
  }
  console.log('🎮 פקודת /ordersgamezone נרשמה');
});

client.on('interactionCreate', async (i) => {
  if (!i.isChatInputCommand() || i.commandName !== 'ordersgamezone') return;
  try {
    const embed = new EmbedBuilder()
      .setColor(COLOR)
      .setTitle('🎮 פקודות Game Zone !')
      .setDescription(GAMEZONE_TEXT)
      .setFooter({ text: i.guild.name, iconURL: i.guild.iconURL() || undefined });
    return i.reply({ embeds: [embed] });
  } catch (err) {
    console.error('ordersgamezone error', err.message);
    if (!i.replied && !i.deferred) i.reply({ content: `❌ ${err.message}`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
});
// ===================== /gobsfivem =====================
const JOBS_TEXT = [
  '/setjob id gundealer = סוחר נשק',
  '/setjob id burgershot = המבורגרי',
  '/setjob id mechanicslomo = מוסך שלמה סיקסט',
  '/setjob id unemployed = מובטל',
  '/setjob id police (מספר ה-JOB) = JOB של משטרה',
  '/setjob id emerald = ג\'וב אמרלד',
  '/setjob id ambulance = ג\'וב של מד"א',
  'lawyer = עורך דין (לא פעיל)',
  'taxi = מוניות',
  'unicorn = מועדון לא חוקי',
  'bbb = מסעדה לא חוקית (לא פעיל כרגע)',
].join('\n');

client.once('clientReady', async () => {
  for (const guild of client.guilds.cache.values()) {
    await guild.commands.create({
      name: 'gobsfivem',
      description: 'רשימת ג\'ובים Fivem',
      default_member_permissions: null,
    }).catch(console.error);
  }
  console.log('💼 פקודת /gobsfivem נרשמה');
});

client.on('interactionCreate', async (i) => {
  if (!i.isChatInputCommand() || i.commandName !== 'gobsfivem') return;
  try {
    const embed = new EmbedBuilder()
      .setColor(COLOR)
      .setTitle("💼 ג'ובים Fivem !")
      .setDescription(JOBS_TEXT)
      .setFooter({ text: i.guild.name, iconURL: i.guild.iconURL() || undefined });
    return i.reply({ embeds: [embed] });
  } catch (err) {
    console.error('gobsfivem error', err.message);
    if (!i.replied && !i.deferred) i.reply({ content: `❌ ${err.message}`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
});
// ===================== /drop =====================
const fs = require('fs');
const DROP_COLOR = 0xFF0000;
const activeDrops = new Map(); // messageId -> { prize, claimed: boolean, openedBy }
const DROPS_LOG_FILE = './drops_log.json';

function canDrop(member) {
  return member.permissions.has(PermissionFlagsBits.Administrator) ||
         member.roles.cache.has(HIGH_STAFF_ROLE_ID);
}

function logDropWin(entry) {
  let log = [];
  try { log = JSON.parse(fs.readFileSync(DROPS_LOG_FILE, 'utf8')); } catch {}
  log.push(entry);
  try { fs.writeFileSync(DROPS_LOG_FILE, JSON.stringify(log, null, 2)); } catch (e) { console.error('drop log write failed', e.message); }
}

client.once('clientReady', async () => {
  for (const guild of client.guilds.cache.values()) {
    await guild.commands.create({
      name: 'drop',
      description: 'פתיחת דרופ לשחקנים',
      default_member_permissions: null,
      options: [
        { name: 'פרס', description: 'מה מחלקים בדרופ', type: 3, required: true },
      ],
    }).catch(console.error);
  }
  console.log('🎁 פקודת /drop נרשמה');
});

client.on('interactionCreate', async (i) => {
  // ---- פתיחת דרופ ----
  if (i.isChatInputCommand() && i.commandName === 'drop') {
    if (!canDrop(i.member)) {
      return i.reply({ content: '❌ הפקודה הזאת מיועדת להנהלה בלבד.', flags: MessageFlags.Ephemeral });
    }

    const prize = i.options.getString('פרס');

    const embed = new EmbedBuilder()
      .setColor(DROP_COLOR)
      .setTitle('🎁 דרופ נפתח!')
      .setDescription(`**הפרס:** ${prize}\n\nהראשון שילחץ על הכפתור - זוכה!`)
      .setFooter({ text: `נפתח על ידי ${i.user.username}` });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('drop_join').setLabel('🎁 תפוס!').setStyle(ButtonStyle.Danger)
    );

    const resp = await i.reply({ embeds: [embed], components: [row], withResponse: true });
    const msg = resp.resource?.message ?? await i.fetchReply();

    activeDrops.set(msg.id, { prize, claimed: false, openedBy: i.user.id });
    return;
  }

  // ---- תפיסת הדרופ ----
  if (i.isButton() && i.customId === 'drop_join') {
    const drop = activeDrops.get(i.message.id);
    if (!drop) {
      return i.reply({ content: '⚠️ הדרופ הזה כבר לא פעיל.', flags: MessageFlags.Ephemeral });
    }
    if (drop.claimed) {
      return i.reply({ content: '⚠️ מצטערים, הדרופ הזה כבר נתפס.', flags: MessageFlags.Ephemeral });
    }

    drop.claimed = true; // נחסם מיד כדי שלא יתפסו שניים בו-זמנית

    const resultEmbed = EmbedBuilder.from(i.message.embeds[0])
      .setColor(DROP_COLOR)
      .setTitle('🎉 הדרופ נתפס!')
      .setDescription(`**הפרס:** ${drop.prize}\n\n🏆 **הזוכה:** <@${i.user.id}>`);

    const disabledRow = new ActionRowBuilder().addComponents(
      ButtonBuilder.from(i.message.components[0].components[0]).setDisabled(true).setLabel('נתפס!')
    );

    await i.update({ embeds: [resultEmbed], components: [disabledRow] });

    await i.channel.send({
      content: `🎉 <@${i.user.id}> תפסת את הדרופ! יש לפתוח טיקט בנושא **"אחר"** כדי לקבל את הפרס.`,
    });

    logDropWin({
      prize: drop.prize,
      winnerId: i.user.id,
      winnerTag: i.user.tag,
      openedBy: drop.openedBy,
      timestamp: new Date().toISOString(),
    });

    activeDrops.delete(i.message.id);
    return;
  }
});
// ===================== /giveaway =====================
const GIVEAWAY_COLOR = 0xFF0000;
const activeGiveaways = new Map(); // messageId -> { prize, host, participants: Set, ended }

client.once('clientReady', async () => {
  for (const guild of client.guilds.cache.values()) {
    await guild.commands.create({
      name: 'giveaway',
      description: 'פתיחת הגרלה',
      default_member_permissions: null,
      options: [
        { name: 'פרס', description: 'מה מגרילים', type: 3, required: true },
        { name: 'זמן', description: 'כמה דקות ההגרלה פתוחה', type: 4, required: true, min_value: 1, max_value: 10080 },
        { name: 'מריץ', description: 'מי מריץ את ההגרלה (ברירת מחדל: אתה)', type: 6, required: false },
      ],
    }).catch(console.error);
  }
  console.log('🎉 פקודת /giveaway נרשמה');
});

client.on('interactionCreate', async (i) => {
  // ---- פתיחת הגרלה ----
  if (i.isChatInputCommand() && i.commandName === 'giveaway') {
    if (!canDrop(i.member)) { // אותה בדיקת הנהלה כמו /drop
      return i.reply({ content: '❌ הפקודה הזאת מיועדת להנהלה בלבד.', flags: MessageFlags.Ephemeral });
    }

    const prize = i.options.getString('פרס');
    const minutes = i.options.getInteger('זמן');
    const host = i.options.getUser('מריץ') ?? i.user;
    const endsAt = Date.now() + minutes * 60 * 1000;

    const embed = new EmbedBuilder()
      .setColor(GIVEAWAY_COLOR)
      .setTitle('🎉 הגרלה נפתחה!')
      .setDescription(
        `**הפרס:** ${prize}\n` +
        `**מריץ ההגרלה:** <@${host.id}>\n` +
        `**נסגרת:** <t:${Math.floor(endsAt / 1000)}:R>\n\n` +
        `לחצו על הכפתור כדי להשתתף!`
      );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('giveaway_join').setLabel('🎉 השתתפות').setStyle(ButtonStyle.Danger)
    );

    const resp = await i.reply({ embeds: [embed], components: [row], withResponse: true });
    const msg = resp.resource?.message ?? await i.fetchReply();

    activeGiveaways.set(msg.id, { prize, host, participants: new Set(), ended: false });

    setTimeout(async () => {
      const gw = activeGiveaways.get(msg.id);
      if (!gw || gw.ended) return;
      gw.ended = true;

      const pool = [...gw.participants];
      const winnerId = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;

      const resultEmbed = new EmbedBuilder()
        .setColor(GIVEAWAY_COLOR)
        .setTitle('🎉 ההגרלה הסתיימה!')
        .setDescription(
          `**הפרס:** ${gw.prize}\n` +
          `**מריץ ההגרלה:** <@${gw.host.id}>\n\n` +
          (winnerId ? `🏆 **הזוכה:** <@${winnerId}>` : '😢 אף אחד לא השתתף בהגרלה.')
        );

      const disabledRow = new ActionRowBuilder().addComponents(
        ButtonBuilder.from(row.components[0]).setDisabled(true).setLabel('ההגרלה נסגרה')
      );

      await msg.edit({ embeds: [resultEmbed], components: [disabledRow] }).catch(() => {});
      if (winnerId) {
        await msg.channel.send({ content: `🎉 <@${winnerId}> ניצחת בהגרלה על **${gw.prize}**! מריץ ההגרלה <@${gw.host.id}> ייצור איתך קשר.` }).catch(() => {});
      }
      activeGiveaways.delete(msg.id);
    }, minutes * 60 * 1000);

    return;
  }

  // ---- הצטרפות להגרלה ----
  if (i.isButton() && i.customId === 'giveaway_join') {
    const gw = activeGiveaways.get(i.message.id);
    if (!gw || gw.ended) {
      return i.reply({ content: '⚠️ ההגרלה הזאת כבר נסגרה.', flags: MessageFlags.Ephemeral });
    }
    if (gw.participants.has(i.user.id)) {
      return i.reply({ content: '⚠️ כבר נרשמת להגרלה הזאת.', flags: MessageFlags.Ephemeral });
    }
    gw.participants.add(i.user.id);
    return i.reply({ content: '✅ נרשמת להגרלה! בהצלחה 🍀', flags: MessageFlags.Ephemeral });
  }
});
// ===================== שער אימות =====================
const VERIFIED_ROLE_ID = '1538849813305626735'; // הרול שיקבל מי שעובר אימות
// const UNVERIFIED_ROLE_ID = 'ID_רול_לא_מאומת'; // אופציונלי - אם יש רול כזה שמוסר באימות

client.once('clientReady', async () => {
  for (const guild of client.guilds.cache.values()) {
    await guild.commands.create({
      name: 'verifypanel',
      description: 'שליחת שער אימות לחדר',
      default_member_permissions: String(PermissionFlagsBits.Administrator),
    }).catch(console.error);
  }
  console.log('🔴 פקודת /verifypanel נרשמה');
});

client.on('interactionCreate', async (i) => {
  // ---- שליחת הפאנל ----
  if (i.isChatInputCommand() && i.commandName === 'verifypanel') {
    const embed = new EmbedBuilder()
      .setColor(0xFF0000)
      .setTitle('🔴 שער אימות ובקרת כניסה | SERVER VERIFICATION 🔴')
      .setDescription(
        'ברוכים הבאים לשרת הרישמי Teddy Packs .\n\n' +
        'בכדי לשמור על אבטחת הקהילה ולמנוע כניסת בוטים ומשתמשים פיקטיביים, הגישה לשאר ערוצי השיח והתוכן מותנית בהשלמת אימות קצר.\n\n' +
        '**שים לב:**\n' +
        'לחיצה על הכפתור מטה מהווה הצהרה כי קראת ואתה מקבל על עצמך את כלל תקנון וחוקי השרת.\n\n' +
        'לחץ על כפתור האימות מטה לקבלת הרשאות כניסה מלאות.'
      )
      .setFooter({ text: '🟥 BY DEVELOPER KAZI 🟥' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('verify_confirm').setLabel('✅ אימות').setStyle(ButtonStyle.Success)
    );

    await i.channel.send({ embeds: [embed], components: [row] });
    return i.reply({ content: '✅ שער האימות נשלח.', flags: MessageFlags.Ephemeral });
  }

  // ---- לחיצה על אימות ----
  if (i.isButton() && i.customId === 'verify_confirm') {
    const member = i.member;

    if (member.roles.cache.has(VERIFIED_ROLE_ID)) {
      return i.reply({ content: '✅ אתה כבר מאומת.', flags: MessageFlags.Ephemeral });
    }

    try {
      await member.roles.add(VERIFIED_ROLE_ID);
      // if (UNVERIFIED_ROLE_ID && member.roles.cache.has(UNVERIFIED_ROLE_ID)) {
      //   await member.roles.remove(UNVERIFIED_ROLE_ID);
      // }
      return i.reply({ content: '✅ עברת אימות בהצלחה! ברוך הבא לשרת.', flags: MessageFlags.Ephemeral });
    } catch (err) {
      console.error('verify error', err.message);
      return i.reply({ content: '❌ קרתה שגיאה באימות. פנה להנהלה.', flags: MessageFlags.Ephemeral });
    }
  }
});
// ===================== הודעת ברוכים הבאים =====================
const WELCOME_CHANNEL_ID = '1538777399297056835';
const WELCOME_IMAGE = 'https://cdn.discordapp.com/banners/1586466864228335749/89af70ef76232b41ed8dd3a269ca4109.webp?size=1024';

client.on('guildMemberAdd', async (member) => {
  try {
    const channel = member.guild.channels.cache.get(WELCOME_CHANNEL_ID);
    if (!channel) return;

    const embed = new EmbedBuilder()
      .setColor(0xFF0000)
      .setTitle('ברוך הבא\\ה | מי שנכנס')
      .setDescription(
        'שמחים שאתם כאן 🙌\n\n' +
        'לפני שמתחילים, קחו רגע לקרוא את הדברים הבסיסיים 👇\n\n' +
        '♦️ עברו על חוקי השרת ושמרו על כבוד אחד לשני\n' +
        '♦️ בלי ספאם, בלי הצפות ובלי פרסומים בלי אישור\n' +
        '♦️ שמרו על שיח נעים ומכבד בכל החדרים\n' +
        '♦️השתמשו בכל ערוץ לפי הנושא שלו כדי לשמור על סדר\n' +
        '♦️אם יש הודעות חשובות, עדכונים — תוכלו למצוא אותם בערוצים המתאימים\n\n' +
        'המטרה פה היא לבנות קהילה טובה, כיפית ומכבדת לכולם 🫶\n' +
        'אז תרגישו חופשי להשתלב, לדבר, להגיב ולהיות חלק מהמשפחה.\n\n' +
        'אם משהו לא ברור, תמיד אפשר לפנות לצוות השרת 🔴\n\n' +
        'תהנו ובהצלחה 🔥❤️'
      )
      .setImage(WELCOME_IMAGE)
      .setThumbnail(member.user.displayAvatarURL())
      .setFooter({ text: `חבר מספר ${member.guild.memberCount}` });

    await channel.send({ content: `👋 ברוכים הבאים <@${member.id}>!`, embeds: [embed] });
  } catch (err) {
    console.error('welcome error', err.message);
  }
});
// ===================== /joinvoice =====================
const OWNER_ROLE_ID = '1538777398059860010'; // אופציונלי - אם יש רול בעלים נוסף מעבר לבעל השרת עצמו

function isOwner(member) {
  return member.id === member.guild.ownerId || member.roles.cache.has(OWNER_ROLE_ID);
}

client.once('clientReady', async () => {
  for (const guild of client.guilds.cache.values()) {
    await guild.commands.create({
      name: 'joinvoice',
      description: 'תיוג כולם להצטרף לשיחה קולית',
      default_member_permissions: null,
      options: [
        {
          name: 'ערוץ',
          description: 'השיחה הקולית שאליה לקרוא',
          type: 7, // CHANNEL
          required: true,
          channel_types: [2, 13], // GuildVoice, GuildStageVoice
        },
      ],
    }).catch(console.error);
  }
  console.log('🔊 פקודת /joinvoice נרשמה');
});

client.on('interactionCreate', async (i) => {
  if (!i.isChatInputCommand() || i.commandName !== 'joinvoice') return;

  if (!isOwner(i.member)) {
    return i.reply({ content: '❌ הפקודה הזאת מיועדת לבעלים בלבד.', flags: MessageFlags.Ephemeral });
  }

  const channel = i.options.getChannel('ערוץ');

  return i.reply({
    content: `@everyone 🔊 כנסו שיחה ${channel} !`,
    allowedMentions: { parse: ['everyone'] },
  });
});
// ===================== הודעות בעלים =====================
const OWNER_MESSAGE_USER_IDS = [
  '1288474886809059362', // קאזי
  '1320785489514467402',       // תחליף ב-ID של החבר שלך
];

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (!OWNER_MESSAGE_USER_IDS.includes(message.author.id)) return;
  if (message.content.startsWith('!')) return; // לא לגעת בפקודות פריפיקס כמו !panel

  if (!message.content.trim() && message.attachments.size === 0) return;

  try {
    const embed = new EmbedBuilder()
      .setColor(0xFF0000)
      .setTitle('👑 הודעת בעלים')
      .setDescription(message.content || '*(ללא טקסט)*')
      .setFooter({ text: `נכתב על ידי: ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })
      .setTimestamp();

    const firstImage = message.attachments.find(a => a.contentType?.startsWith('image/'));
    if (firstImage) embed.setImage(firstImage.url);

    await message.delete().catch(() => {});
    await message.channel.send({ embeds: [embed] });
  } catch (err) {
    console.error('owner message error', err.message);
  }
});
// ===================== /Seniorlevelroles =====================
const SENIOR_ROLES_TEXT = [
  '@🙇┆באדי הבחור 🙇\nיורה תמיד באדי אבל בנינו אנחנו לא מודים שהוא טוב',
  '',
  '@💫┆יורה לראש פוקסוינר\nילד גרוע שכולם שונאים אותו מבחוץ אבל מבפנים שרופים על הטוסיק שלו',
  '',
  '@❤️┆חבר טוב ❤️\nילד חמוד אבל הוא לא מספיק חבר',
  '',
  '@🤍┆חבר עוד יותר טוב 🤍\nחבר טוב סומך עליו הוא ילד מתוק אוהב אותך',
  '',
  '@🔪┆שותף לפשע 🔪\nמושפע מגעיל תפסיק להגרר',
  '',
  '@🖤┆ילד בעיתי 🖤 🥷\nתמיד רב עם ילדים מחפש את כולם רק רוצה להיות בחובות',
].join('\n');

client.once('clientReady', async () => {
  for (const guild of client.guilds.cache.values()) {
    await guild.commands.create({
      name: 'seniorlevelroles',
      description: 'רולים לאנשים בכירים',
      default_member_permissions: null,
    }).catch(console.error);
  }
  console.log('🔪 פקודת /seniorlevelroles נרשמה');
});

client.on('interactionCreate', async (i) => {
  if (!i.isChatInputCommand() || i.commandName !== 'seniorlevelroles') return;
  try {
    const embed = new EmbedBuilder()
      .setColor(0xFF0000)
      .setTitle('רולים לאנשים בכירים 🔪🥷')
      .setDescription(SENIOR_ROLES_TEXT);
    return i.reply({ embeds: [embed] });
  } catch (err) {
    console.error('seniorlevelroles error', err.message);
    if (!i.replied && !i.deferred) i.reply({ content: `❌ ${err.message}`, flags: MessageFlags.Ephemeral }).catch(() => {});
  }
});
// ===================== /dm ו-/dmowner =====================
async function sendStaffDM(i, titleText, checkFn, deniedMsg) {
  if (!checkFn(i.member)) {
    return i.reply({ content: deniedMsg, flags: MessageFlags.Ephemeral });
  }

  const targetUser = i.options.getUser('משתמש');
  const text = i.options.getString('הודעה');

  const embed = new EmbedBuilder()
    .setColor(0xFF0000)
    .setTitle(titleText)
    .setDescription(text)
    .setFooter({ text: i.guild.name, iconURL: i.guild.iconURL() || undefined })
    .setTimestamp();

  try {
    await targetUser.send({ embeds: [embed] });
    return i.reply({ content: `✅ ההודעה נשלחה בהצלחה ל-${targetUser.tag}.`, flags: MessageFlags.Ephemeral });
  } catch (err) {
    console.error('dm send error', err.message);
    return i.reply({ content: `❌ לא הצלחתי לשלוח הודעה ל-${targetUser.tag} (ייתכן שהפרטיות שלו חסומה).`, flags: MessageFlags.Ephemeral });
  }
}

client.once('clientReady', async () => {
  for (const guild of client.guilds.cache.values()) {
    await guild.commands.create({
      name: 'dm',
      description: 'שליחת הודעה פרטית מהנהלה',
      default_member_permissions: null,
      options: [
        { name: 'משתמש', description: 'למי לשלוח', type: 6, required: true },
        { name: 'הודעה', description: 'תוכן ההודעה', type: 3, required: true },
      ],
    }).catch(console.error);

    await guild.commands.create({
      name: 'dmowner',
      description: 'שליחת הודעה פרטית מהבעלים',
      default_member_permissions: null,
      options: [
        { name: 'משתמש', description: 'למי לשלוח', type: 6, required: true },
        { name: 'הודעה', description: 'תוכן ההודעה', type: 3, required: true },
      ],
    }).catch(console.error);
  }
  console.log('✉️ פקודות /dm ו-/dmowner נרשמו');
});

client.on('interactionCreate', async (i) => {
  if (!i.isChatInputCommand()) return;

  if (i.commandName === 'dm') {
    return sendStaffDM(i, 'הודעה מהנהלת 📩| Teddy Packs', canDrop, '❌ הפקודה הזאת מיועדת להנהלה בלבד.');
  }

  if (i.commandName === 'dmowner') {
    return sendStaffDM(i, 'הודעה מבעלים 👑 | Teddy Packs', isOwner, '❌ הפקודה הזאת מיועדת לבעלים בלבד.');
  }
});
async function sendStaffDM(i, titleText, checkFn, deniedMsg) {
  if (!checkFn(i.member)) {
    return i.reply({ content: deniedMsg, flags: MessageFlags.Ephemeral });
  }

  const targetUser = i.options.getUser('משתמש');
  const text = i.options.getString('הודעה');

  const dmEmbed = new EmbedBuilder()
    .setColor(0xFF0000)
    .setTitle(titleText)
    .setDescription(text)
    .setFooter({ text: i.guild.name, iconURL: i.guild.iconURL() || undefined })
    .setTimestamp();

  const logEmbed = new EmbedBuilder()
    .setColor(0xFF0000)
    .setTitle('📨 לוג הודעה פרטית')
    .addFields(
      { name: 'נשלח על ידי', value: `<@${i.user.id}>`, inline: true },
      { name: 'נשלח אל', value: `<@${targetUser.id}>`, inline: true },
      { name: 'תוכן ההודעה', value: text },
    )
    .setTimestamp();

  try {
    await targetUser.send({ embeds: [dmEmbed] });
    return i.reply({ embeds: [logEmbed] });
  } catch (err) {
    console.error('dm send error', err.message);
    return i.reply({ content: `❌ לא הצלחתי לשלוח הודעה ל-${targetUser.tag} (ייתכן שהפרטיות שלו חסומה).`, flags: MessageFlags.Ephemeral });
  }
}
// ===================== לוג טיקטים + תמליל =====================
const TICKET_LOG_CHANNEL_ID = 'I1550480818257010770';

async function buildTranscript(channel) {
  let all = [], lastId;
  while (true) {
    const batch = await channel.messages.fetch(lastId ? { limit: 100, before: lastId } : { limit: 100 });
    if (batch.size === 0) break;
    all = all.concat([...batch.values()]);
    lastId = batch.last().id;
    if (batch.size < 100) break;
  }
  all.reverse();
  const lines = all.map(m => {
    const time = new Date(m.createdTimestamp).toLocaleString('he-IL');
    const content = m.content || (m.attachments.size ? `[קובץ: ${[...m.attachments.values()].map(a => a.url).join(', ')}]` : '[ללא תוכן]');
    return `[${time}] ${m.author.tag}: ${content}`;
  });
  return lines.join('\n') || 'אין הודעות בטיקט.';
}

async function finalizeTicketClose(channel, closedByUser, openerId) {
  const transcriptText = await buildTranscript(channel);
  const buffer = Buffer.from(transcriptText, 'utf-8');

  const detailsEmbed = new EmbedBuilder()
    .setColor(0xFF0000).setTitle('🎫 הטיקט שלך נסגר')
    .addFields(
      { name: 'שם הטיקט', value: channel.name, inline: true },
      { name: 'נסגר על ידי', value: closedByUser.tag, inline: true },
      { name: 'נפתח בתאריך', value: `<t:${Math.floor(channel.createdTimestamp / 1000)}:F>` },
    ).setTimestamp();

  if (openerId) {
    try {
      const openerMember = await channel.guild.members.fetch(openerId);
      await openerMember.send({ embeds: [detailsEmbed], files: [new AttachmentBuilder(buffer, { name: `ticket-${channel.name}.txt` })] });
    } catch (err) { console.error('ticket DM transcript failed', err.message); }
  }

  const logCh = channel.guild.channels.cache.get(TICKET_LOG_CHANNEL_ID);
  if (logCh) {
    const logEmbed = new EmbedBuilder()
      .setColor(0xFF0000).setTitle('🎫 טיקט נסגר')
      .addFields(
        { name: 'שם הטיקט', value: channel.name, inline: true },
        { name: 'נסגר על ידי', value: `<@${closedByUser.id}>`, inline: true },
        ...(openerId ? [{ name: 'נפתח על ידי', value: `<@${openerId}>`, inline: true }] : []),
      ).setTimestamp();
    await logCh.send({ embeds: [logEmbed], files: [new AttachmentBuilder(buffer, { name: `ticket-${channel.name}.txt` })] }).catch(() => {});
  }

  await channel.delete().catch(() => {});
}
// ===================== לוג כללי =====================
const LOG_CHANNEL_ID = '1586514096621232179';

async function sendLog(guild, embed) {
  const ch = guild.channels.cache.get(LOG_CHANNEL_ID);
  if (!ch) return;
  await ch.send({ embeds: [embed] }).catch(() => {});
}

client.on('messageDelete', async (message) => {
  if (!message.guild || message.author?.bot) return;
  const embed = new EmbedBuilder()
    .setColor(0xFF0000).setTitle('🗑️ הודעה נמחקה')
    .addFields(
      { name: 'משתמש', value: `<@${message.author?.id ?? 'לא ידוע'}>`, inline: true },
      { name: 'חדר', value: `${message.channel}`, inline: true },
      { name: 'תוכן', value: message.content?.slice(0, 1000) || '*(ללא טקסט / תמונה)*' },
    ).setTimestamp();
  await sendLog(message.guild, embed);
});

client.on('messageUpdate', async (oldMsg, newMsg) => {
  if (!newMsg.guild || newMsg.author?.bot) return;
  if (oldMsg.content === newMsg.content) return;
  const embed = new EmbedBuilder()
    .setColor(0xFF0000).setTitle('✏️ הודעה נערכה')
    .addFields(
      { name: 'משתמש', value: `<@${newMsg.author.id}>`, inline: true },
      { name: 'חדר', value: `${newMsg.channel}`, inline: true },
      { name: 'לפני', value: oldMsg.content?.slice(0, 500) || '*(ריק)*' },
      { name: 'אחרי', value: newMsg.content?.slice(0, 500) || '*(ריק)*' },
    ).setTimestamp();
  await sendLog(newMsg.guild, embed);
});

client.on('guildMemberAdd', async (member) => {
  const embed = new EmbedBuilder()
    .setColor(0x00FF00).setTitle('📥 חבר הצטרף')
    .setDescription(`<@${member.id}> (${member.user.tag})`)
    .setThumbnail(member.user.displayAvatarURL())
    .setFooter({ text: `חבר מספר ${member.guild.memberCount}` }).setTimestamp();
  await sendLog(member.guild, embed);
});

client.on('guildMemberRemove', async (member) => {
  const embed = new EmbedBuilder()
    .setColor(0xFF0000).setTitle('📤 חבר עזב')
    .setDescription(`<@${member.id}> (${member.user.tag})`)
    .setThumbnail(member.user.displayAvatarURL()).setTimestamp();
  await sendLog(member.guild, embed);
});

client.on('guildMemberUpdate', async (oldM, newM) => {
  if (oldM.nickname !== newM.nickname) {
    const embed = new EmbedBuilder()
      .setColor(0xFF0000).setTitle('📝 שינוי כינוי')
      .addFields(
        { name: 'משתמש', value: `<@${newM.id}>` },
        { name: 'לפני', value: oldM.nickname || oldM.user.username, inline: true },
        { name: 'אחרי', value: newM.nickname || newM.user.username, inline: true },
      ).setTimestamp();
    await sendLog(newM.guild, embed);
  }
  const added = newM.roles.cache.filter(r => !oldM.roles.cache.has(r.id));
  const removed = oldM.roles.cache.filter(r => !newM.roles.cache.has(r.id));
  if (added.size || removed.size) {
    const embed = new EmbedBuilder()
      .setColor(0xFF0000).setTitle('🎭 שינוי רולים')
      .addFields(
        { name: 'משתמש', value: `<@${newM.id}>` },
        ...(added.size ? [{ name: 'נוספו', value: added.map(r => `${r}`).join(', ') }] : []),
        ...(removed.size ? [{ name: 'הוסרו', value: removed.map(r => `${r}`).join(', ') }] : []),
      ).setTimestamp();
    await sendLog(newM.guild, embed);
  }
});

client.on('guildBanAdd', async (ban) => {
  await sendLog(ban.guild, new EmbedBuilder().setColor(0xFF0000).setTitle('🔨 משתמש קיבל באן').setDescription(`<@${ban.user.id}> (${ban.user.tag})`).setTimestamp());
});
client.on('guildBanRemove', async (ban) => {
  await sendLog(ban.guild, new EmbedBuilder().setColor(0x00FF00).setTitle('🔓 הוסר באן').setDescription(`<@${ban.user.id}> (${ban.user.tag})`).setTimestamp());
});

client.on('channelCreate', async (channel) => {
  if (!channel.guild) return;
  await sendLog(channel.guild, new EmbedBuilder().setColor(0x00FF00).setTitle('📁 חדר נוצר').setDescription(`${channel}`).setTimestamp());
});
client.on('channelDelete', async (channel) => {
  if (!channel.guild) return;
  await sendLog(channel.guild, new EmbedBuilder().setColor(0xFF0000).setTitle('🗑️ חדר נמחק').setDescription(`#${channel.name}`).setTimestamp());
});

client.on('voiceStateUpdate', async (oldState, newState) => {
  const member = newState.member;
  if (!oldState.channel && newState.channel) {
    await sendLog(member.guild, new EmbedBuilder().setColor(0x00FF00).setTitle('🔊 הצטרפות לשיחה קולית').setDescription(`<@${member.id}> נכנס ל-${newState.channel}`).setTimestamp());
  } else if (oldState.channel && !newState.channel) {
    await sendLog(member.guild, new EmbedBuilder().setColor(0xFF0000).setTitle('🔇 יציאה משיחה קולית').setDescription(`<@${member.id}> יצא מ-${oldState.channel}`).setTimestamp());
  } else if (oldState.channel && newState.channel && oldState.channel.id !== newState.channel.id) {
    await sendLog(member.guild, new EmbedBuilder().setColor(0xFFA500).setTitle('🔀 מעבר בין שיחות קוליות').setDescription(`<@${member.id}>: ${oldState.channel} ➜ ${newState.channel}`).setTimestamp());
  }
});