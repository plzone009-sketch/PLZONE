const {
  Client,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder
} = require('discord.js');

const fs = require('node:fs');
const path = require('node:path');

// ======================================
// PLZONE BOT - USTAWIENIA
// ======================================

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  throw new Error('Brakuje DISCORD_TOKEN, CLIENT_ID lub GUILD_ID!');
}

const XP_FILE = path.join(__dirname, 'xp-data.json');
const XP_COOLDOWN = 60 * 1000;
const XP_MIN = 5;
const XP_MAX = 15;
const XP_PER_LEVEL = 100;
const cooldowns = new Map();

let xpData = {};

if (fs.existsSync(XP_FILE)) {
  try {
    xpData = JSON.parse(fs.readFileSync(XP_FILE, 'utf8'));
  } catch (error) {
    console.error('Nie udało się odczytać XP:', error);
  }
}

function saveXP() {
  fs.writeFileSync(XP_FILE, JSON.stringify(xpData, null, 2));
}

function getUserData(guildId, userId) {
  if (!xpData[guildId]) xpData[guildId] = {};
  if (!xpData[guildId][userId]) {
    xpData[guildId][userId] = { xp: 0 };
  }
  return xpData[guildId][userId];
}

function getLevel(xp) {
  return Math.floor(xp / XP_PER_LEVEL);
}

function getProgress(xp) {
  return xp % XP_PER_LEVEL;
}

function makeBar(progress) {
  const filled = Math.floor(progress / 10);
  return '🟪'.repeat(filled) + '⬛'.repeat(10 - filled);
}

// ======================================
// KOMENDY
// ======================================

const commands = [

  new SlashCommandBuilder()
    .setName('mute')
    .setDescription('Wycisz użytkownika')
    .addUserOption(o =>
      o.setName('uzytkownik')
        .setDescription('Kogo wyciszyć?')
        .setRequired(true))
    .addIntegerOption(o =>
      o.setName('minuty')
        .setDescription('Czas w minutach')
        .setMinValue(1)
        .setMaxValue(40320)
        .setRequired(true))
    .addStringOption(o =>
      o.setName('powod')
        .setDescription('Powód wyciszenia')),

  new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Zbanuj użytkownika')
    .addUserOption(o =>
      o.setName('uzytkownik')
        .setDescription('Kogo zbanować?')
        .setRequired(true))
    .addStringOption(o =>
      o.setName('powod')
        .setDescription('Powód bana')),

  new SlashCommandBuilder()
    .setName('reklama')
    .setDescription('Wyślij reklamę')
    .addStringOption(o =>
      o.setName('tresc')
        .setDescription('Treść reklamy')
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName('ogloszenie')
    .setDescription('Opublikuj ogłoszenie PLZONE')
    .addStringOption(o =>
      o.setName('tytul')
        .setDescription('Tytuł ogłoszenia')
        .setMaxLength(256)
        .setRequired(true))
    .addStringOption(o =>
      o.setName('tresc')
        .setDescription('Treść ogłoszenia')
        .setMaxLength(4000)
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName('info')
    .setDescription('Informacje o PLZONE BOT'),

  new SlashCommandBuilder()
    .setName('profil')
    .setDescription('Zobacz profil XP')
    .addUserOption(o =>
      o.setName('uzytkownik')
        .setDescription('Profil wybranej osoby')),

  new SlashCommandBuilder()
    .setName('ranking')
    .setDescription('Ranking XP PLZONE'),

  new SlashCommandBuilder()
    .setName('poziom')
    .setDescription('Sprawdź swój poziom')
    .addUserOption(o =>
      o.setName('uzytkownik')
        .setDescription('Wybrany użytkownik')),

  new SlashCommandBuilder()
    .setName('xp')
    .setDescription('Sprawdź swoje XP')
    .addUserOption(o =>
      o.setName('uzytkownik')
        .setDescription('Wybrany użytkownik'))

].map(command => command.toJSON());

// ======================================
// KLIENT
// ======================================

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages
  ]
});

client.once(Events.ClientReady, bot => {
  bot.user.setPresence({
    activities: [{ name: '👀 Ogląda PLZONE', type: 0 }],
    status: 'dnd'
  });

  console.log(`PLZONE BOT działa jako ${bot.user.tag}!`);
});

// ======================================
// SYSTEM XP
// ======================================

client.on(Events.MessageCreate, message => {
  if (!message.guild || message.author.bot) return;

  const key = `${message.guild.id}-${message.author.id}`;
  const now = Date.now();

  if (cooldowns.has(key) && now - cooldowns.get(key) < XP_COOLDOWN) {
    return;
  }

  cooldowns.set(key, now);

  const data = getUserData(message.guild.id, message.author.id);
  const oldLevel = getLevel(data.xp);

  const earnedXP =
    Math.floor(Math.random() * (XP_MAX - XP_MIN + 1)) + XP_MIN;

  data.xp += earnedXP;
  saveXP();

  const newLevel = getLevel(data.xp);

  if (newLevel > oldLevel) {
    message.channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(0xA020F0)
          .setTitle('🏆 NOWY POZIOM!')
          .setDescription(
            `Gratulacje ${message.author}!\n\n` +
            `Awansujesz na **poziom ${newLevel}**! 💜`
          )
          .setFooter({ text: 'PLZONE • System poziomów' })
          .setTimestamp()
      ]
    }).catch(console.error);
  }
});

// ======================================
// OBSŁUGA KOMEND
// ======================================

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;

  try {
    const name = interaction.commandName;

    // INFO
    if (name === 'info') {
      return interaction.reply({
        content: '💜 Jestem PLZONE BOT! Działam na serwerze PLZONE.',
        ephemeral: true
      });
    }

    // MUTE
    if (name === 'mute') {
      if (!interaction.memberPermissions.has(PermissionFlagsBits.ModerateMembers)) {
        return interaction.reply({
          content: '❌ Nie masz uprawnień do wyciszania!',
          ephemeral: true
        });
      }

      const user = interaction.options.getUser('uzytkownik');
      const minutes = interaction.options.getInteger('minuty');
      const reason = interaction.options.getString('powod') || 'Brak podanego powodu';

      const member = await interaction.guild.members.fetch(user.id);
      await member.timeout(minutes * 60 * 1000, reason);

      return interaction.reply(
        `🔇 ${user.tag} został wyciszony na ${minutes} minut. Powód: ${reason}`
      );
    }

    // BAN
    if (name === 'ban') {
      if (!interaction.memberPermissions.has(PermissionFlagsBits.BanMembers)) {
        return interaction.reply({
          content: '❌ Nie masz uprawnień do banowania!',
          ephemeral: true
        });
      }

      const user = interaction.options.getUser('uzytkownik');
      const reason = interaction.options.getString('powod') || 'Brak podanego powodu';

      await interaction.guild.members.ban(user.id, { reason });

      return interaction.reply(`🔨 ${user.tag} został zbanowany. Powód: ${reason}`);
    }

    // REKLAMA
    if (name === 'reklama') {
      if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({
          content: '❌ Nie masz uprawnień do reklam!',
          ephemeral: true
        });
      }

      const text = interaction.options.getString('tresc');

      return interaction.reply({
        content: `📢 **REKLAMA PLZONE**\n\n${text}`,
        allowedMentions: { parse: [] }
      });
    }

    // OGŁOSZENIE
    if (name === 'ogloszenie') {
      const title = interaction.options.getString('tytul');
      const text = interaction.options.getString('tresc');

      const embed = new EmbedBuilder()
        .setColor(0xA020F0)
        .setTitle(`📢 ${title}`)
        .setDescription(text)
        .setFooter({ text: 'PLZONE • Oficjalne ogłoszenie' })
        .setTimestamp();

      return interaction.reply({
        embeds: [embed],
        allowedMentions: { parse: [] }
      });
    }

    // PROFIL
    if (name === 'profil') {
      const user = interaction.options.getUser('uzytkownik') || interaction.user;
      const data = getUserData(interaction.guildId, user.id);
      const level = getLevel(data.xp);
      const progress = getProgress(data.xp);

      const embed = new EmbedBuilder()
        .setColor(0xA020F0)
        .setTitle(`👤 PROFIL PLZONE • ${user.username}`)
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: '🏆 Poziom', value: `${level}`, inline: true },
          { name: '💎 Łączne XP', value: `${data.xp}`, inline: true },
          { name: '⭐ Do następnego poziomu', value: `${progress}/100`, inline: true },
          { name: '📊 Postęp', value: `${makeBar(progress)}\n${progress}%`, inline: false }
        )
        .setFooter({ text: 'PLZONE • System XP' });

      return interaction.reply({ embeds: [embed] });
    }

    // POZIOM
    if (name === 'poziom') {
      const user = interaction.options.getUser('uzytkownik') || interaction.user;
      const data = getUserData(interaction.guildId, user.id);

      return interaction.reply(
        `🏆 **${user.username}** ma poziom **${getLevel(data.xp)}**!`
      );
    }

    // XP
    if (name === 'xp') {
      const user = interaction.options.getUser('uzytkownik') || interaction.user;
      const data = getUserData(interaction.guildId, user.id);

      return interaction.reply(
        `💎 **${user.username}** ma łącznie **${data.xp} XP**!`
      );
    }

    // RANKING
    if (name === 'ranking') {
      const guildData = xpData[interaction.guildId] || {};

      const ranking = Object.entries(guildData)
        .sort((a, b) => b[1].xp - a[1].xp)
        .slice(0, 10);

      if (ranking.length === 0) {
        return interaction.reply('📊 Ranking jest jeszcze pusty. Zacznij pisać na serwerze!');
      }

      const lines = await Promise.all(
        ranking.map(async ([userId, data], index) => {
          const member = await interaction.guild.members.fetch(userId).catch(() => null);
          const username = member ? member.user.username : `Użytkownik ${userId}`;
          const medals = ['🥇', '🥈', '🥉'];

          return `${medals[index] || `**${index + 1}.**`} **${username}** — poziom ${getLevel(data.xp)} • ${data.xp} XP`;
        })
      );

      const embed = new EmbedBuilder()
        .setColor(0xA020F0)
        .setTitle('🏆 RANKING PLZONE')
        .setDescription(lines.join('\n'))
        .setFooter({ text: 'PLZONE • TOP 10 użytkowników' })
        .setTimestamp();

      return interaction.reply({ embeds: [embed] });
    }

  } catch (error) {
    console.error('Błąd komendy:', error);

    const message = {
      content: '❌ Wystąpił błąd podczas wykonywania komendy.',
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(message);
    } else {
      await interaction.reply(message);
    }
  }
});

// ======================================
// REJESTRACJA KOMEND
// ======================================

async function startBot() {
  const rest = new REST({ version: '10' }).setToken(TOKEN);

  const registered = await rest.put(
    Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
    { body: commands }
  );

  console.log('ZAREJESTROWANE KOMENDY:');
  console.log(registered.map(c => c.name));

  await client.login(TOKEN);
}

startBot().catch(console.error);

