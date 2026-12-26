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
