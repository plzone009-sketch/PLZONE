const {
  Client,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType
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

const PURPLE = 0xA020F0;
const XP_FILE = path.join(__dirname, 'xp-data.json');
const LEVEL_FILE = path.join(__dirname, 'level-config.json');
const DAILY_TOP_FILE = path.join(__dirname, 'daily-topka.json');

const XP_COOLDOWN = 60 * 1000;
const XP_MIN = 5;
const XP_MAX = 15;
const XP_PER_LEVEL = 100;

const cooldowns = new Map();

let xpData = {};
let levelConfig = {};

let dailyTopData = {
  users: {},
  channelId: null,
  lastPublishedDate: null,
  lastResetDate: null
};

// ======================================
// WCZYTYWANIE DANYCH
// ======================================

if (fs.existsSync(XP_FILE)) {
  try {
    xpData = JSON.parse(fs.readFileSync(XP_FILE, 'utf8'));
  } catch (error) {
    console.error('Nie udało się odczytać danych XP:', error);
  }
}

if (fs.existsSync(LEVEL_FILE)) {
  try {
    levelConfig = JSON.parse(fs.readFileSync(LEVEL_FILE, 'utf8'));
  } catch (error) {
    console.error('Błąd ustawień kanału poziomów:', error);
  }
}

if (fs.existsSync(DAILY_TOP_FILE)) {
  try {
    dailyTopData = {
      ...dailyTopData,
      ...JSON.parse(fs.readFileSync(DAILY_TOP_FILE, 'utf8'))
    };
  } catch (error) {
    console.error('Błąd odczytu dziennej TOPKI:', error);
  }
}

// ======================================
// ZAPIS DANYCH
// ======================================

function saveXP() {
  fs.writeFileSync(XP_FILE, JSON.stringify(xpData, null, 2));
}

function saveLevelConfig() {
  fs.writeFileSync(LEVEL_FILE, JSON.stringify(levelConfig, null, 2));
}

function saveDailyTop() {
  fs.writeFileSync(
    DAILY_TOP_FILE,
    JSON.stringify(dailyTopData, null, 2)
  );
}

function getUserData(guildId, userId) {
  if (!xpData[guildId]) xpData[guildId] = {};

  if (!xpData[guildId][userId]) {
    xpData[guildId][userId] = {
      xp: 0,
      messages: 0
    };
  }

  const data = xpData[guildId][userId];

  if (typeof data.xp !== 'number') data.xp = 0;
  if (typeof data.messages !== 'number') data.messages = 0;

  return data;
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
// DZIENNA TOPKA - CZAS POLSKI
// ======================================

function getPolishTime() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());

  const value = type =>
    parts.find(part => part.type === type).value;

  return {
    date: `${value('year')}-${value('month')}-${value('day')}`,
    hour: Number(value('hour')),
    minute: Number(value('minute'))
  };
}

// ======================================
// PUBLIKOWANIE DZIENNEJ TOPKI
// ======================================

async function publishDailyTop() {
  const guild = client.guilds.cache.get(GUILD_ID);

  if (!guild) {
    console.error('Nie znaleziono serwera PLZONE.');
    return false;
  }

  if (!dailyTopData.channelId) {
    console.error('Nie ustawiono kanału dziennej TOPKI!');
    return false;
  }

  const channel = await guild.channels
    .fetch(dailyTopData.channelId)
    .catch(() => null);

  if (!channel || channel.type !== ChannelType.GuildText) {
    console.error('Nie znaleziono ustawionego kanału TOPKI.');
    return false;
  }

  // Kopia statystyk do opublikowania
  const snapshot = { ...dailyTopData.users };

  const ranking = Object.entries(snapshot)
    .filter(([, messages]) => messages > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  const totalMessages = Object.values(snapshot)
    .reduce((sum, messages) => sum + messages, 0);

  const medals = ['🥇', '🥈', '🥉'];

  let description = '';

  for (let i = 0; i < ranking.length; i++) {
    const [userId, messages] = ranking[i];

    const member = await guild.members
      .fetch(userId)
      .catch(() => null);

    const username = member
      ? member.user.username
      : `Użytkownik ${userId}`;

    const place = medals[i] || `**${i + 1}.**`;

    description +=
      `${place} **${username}**\n` +
      `┗ 💬 **${messages.toLocaleString('pl-PL')}** wiadomości\n\n`;
  }

  if (!description) {
    description = 'Dzisiaj nikt nie napisał wiadomości.';
  }

  const embed = new EmbedBuilder()
    .setColor(PURPLE)
    .setTitle('💬 TOP 10 • NAJAKTYWNIEJSI PL ZONE')
    .setDescription(
      '━━━━━━━━━━━━━━━━━━━━\n' +
      description +
      '━━━━━━━━━━━━━━━━━━━━'
    )
    .addFields({
      name: '📊 Łączna liczba wiadomości',
      value: `**${totalMessages.toLocaleString('pl-PL')}**`,
      inline: false
    })
    .setFooter({
      text: 'PLZONE • Ranking aktywności • Dzienna TOP 10'
    })
    .setTimestamp();

  try {
    // Wysłanie nowego rankingu
    await channel.send({ embeds: [embed] });

    console.log('Dzienna TOP 10 została opublikowana!');

    return true;
  } catch (error) {
    console.error('Nie udało się wysłać TOPKI:', error);
    return false;
  }
}

// ======================================
// RESET DZIENNEJ TOPKI
// ======================================

function resetDailyTop() {
  dailyTopData.users = {};
  saveDailyTop();

  console.log('Dzienny licznik TOPKI został wyzerowany!');
}

// ======================================
// AUTOMATYCZNY HARMONOGRAM
// ======================================

let dailyTopCheckRunning = false;

function startDailyTopScheduler() {
  console.log('Uruchomiono automatyczną TOPKĘ PLZONE.');

  setInterval(async () => {
    if (dailyTopCheckRunning) return;

    dailyTopCheckRunning = true;

    try {
      const time = getPolishTime();

      // 00:00 - publikacja TOPKI
      // Jeśli bot był chwilowo offline, spróbuje opublikować po uruchomieniu.
      if (
        time.hour === 0 &&
        dailyTopData.lastPublishedDate !== time.date
      ) {
        const published = await publishDailyTop();

        if (published) {
          dailyTopData.lastPublishedDate = time.date;
          saveDailyTop();
        }
      }

      // 00:01 lub później - reset dopiero po udanej publikacji
      if (
        time.hour === 0 &&
        time.minute >= 1 &&
        dailyTopData.lastPublishedDate === time.date &&
        dailyTopData.lastResetDate !== time.date
      ) {
        resetDailyTop();

        dailyTopData.lastResetDate = time.date;
        saveDailyTop();
      }

    } catch (error) {
      console.error('Błąd harmonogramu TOPKI:', error);
    } finally {
      dailyTopCheckRunning = false;
    }

  }, 5000);
}

// ======================================
// RANGI OBSŁUGUJĄCE TICKETY
// ======================================

function getSupportRoles(guild) {
  const supportNames = [
    'owner',
    'co owner',
    'technik',
    'plzone developer',
    'head administrator',
    'administrator',
    'moderator'
  ];

  return guild.roles.cache.filter(role => {
    const roleName = role.name.toLowerCase();

    return supportNames.some(name => roleName.includes(name));
  });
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
    .setName('pomoc')
    .setDescription('Pokaż wszystkie komendy PLZONE BOTA'),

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
        .setDescription('Wybrany użytkownik')),

  new SlashCommandBuilder()
    .setName('topka')
    .setDescription('TOP 10 najbardziej aktywnych osób na serwerze'),

  new SlashCommandBuilder()
    .setName('ustaw-topke')
    .setDescription('Ustaw kanał automatycznej dziennej TOPKI')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o =>
      o.setName('kanal')
        .setDescription('Wybierz kanał, na którym ma być TOPKA')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName('ticket-setup')
    .setDescription('Utwórz panel ticketów PLZONE')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('ustaw-poziomy')
    .setDescription('Ustaw kanał powiadomień o nowych poziomach')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o =>
      o.setName('kanal')
        .setDescription('Wybierz kanał poziomów')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true))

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

  // Uruchomienie harmonogramu bez restartowania bota
  startDailyTopScheduler();
});

// ======================================
// SYSTEM XP I LICZENIE WIADOMOŚCI
// ======================================

client.on(Events.MessageCreate, async message => {
  if (!message.guild || message.author.bot) return;

  const data = getUserData(message.guild.id, message.author.id);

  // Dotychczasowy licznik wszystkich wiadomości
  data.messages += 1;

  // Dzienny licznik wiadomości TOPKI
  if (!dailyTopData.users[message.author.id]) {
    dailyTopData.users[message.author.id] = 0;
  }

  dailyTopData.users[message.author.id] += 1;
  saveDailyTop();

  const key = `${message.guild.id}-${message.author.id}`;
  const now = Date.now();

  // XP tylko raz na 60 sekund
  if (
    !cooldowns.has(key) ||
    now - cooldowns.get(key) >= XP_COOLDOWN
  ) {
    cooldowns.set(key, now);

    const oldLevel = getLevel(data.xp);

    const earnedXP =
      Math.floor(Math.random() * (XP_MAX - XP_MIN + 1)) + XP_MIN;

    data.xp += earnedXP;

    const newLevel = getLevel(data.xp);

    // NOWY POZIOM - WYSYŁANIE NA WYBRANY KANAŁ
    if (newLevel > oldLevel) {
      const levelChannelId = levelConfig[message.guild.id];

      if (levelChannelId) {
        const levelChannel = await message.guild.channels
          .fetch(levelChannelId)
          .catch(() => null);

        if (levelChannel && levelChannel.isTextBased()) {
          await levelChannel.send({
            embeds: [
              new EmbedBuilder()
                .setColor(PURPLE)
                .setTitle('🏆 NOWY POZIOM!')
                .setThumbnail(message.author.displayAvatarURL())
                .setDescription(
                  `Gratulacje ${message.author}!\n\n` +
                  `Awansujesz na **poziom ${newLevel}**! 💜`
                )
                .setFooter({ text: 'PLZONE • System poziomów' })
                .setTimestamp()
            ],
            allowedMentions: {
              users: [message.author.id]
            }
          }).catch(console.error);
        }
      }
    }
  }

  saveXP();
});

// ======================================
// OBSŁUGA INTERAKCJI
// ======================================

client.on(Events.InteractionCreate, async interaction => {
  try {

    // ==================================
    // OTWIERANIE TICKETA
    // ==================================

    if (
      interaction.isButton() &&
      interaction.customId === 'plzone_open_ticket'
    ) {
      const guild = interaction.guild;
      if (!guild) return;

      await interaction.deferReply({ ephemeral: true });
      await guild.channels.fetch();

      const existing = guild.channels.cache.find(channel =>
        channel.type === ChannelType.GuildText &&
        channel.topic === `PLZONE_TICKET:${interaction.user.id}`
      );

      if (existing) {
        return interaction.editReply({
          content: `❌ Masz już otwarty ticket: ${existing}`
        });
      }

      let category = guild.channels.cache.find(channel =>
        channel.type === ChannelType.GuildCategory &&
        channel.name === '🎫 TICKETY'
      );

      if (!category) {
        category = await guild.channels.create({
          name: '🎫 TICKETY',
          type: ChannelType.GuildCategory
        });
      }

      const supportRoles = getSupportRoles(guild);

      const permissions = [
        {
          id: guild.roles.everyone.id,
          deny: [PermissionFlagsBits.ViewChannel]
        },
        {
          id: interaction.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles
          ]
        },
        {
          id: client.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.ManageChannels,
            PermissionFlagsBits.ManageMessages
          ]
        }
      ];

      for (const role of supportRoles.values()) {
        permissions.push({
          id: role.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory
          ]
        });
      }

      const safeName = interaction.user.username
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '')
        .slice(0, 70) || 'uzytkownik';

      const ticketChannel = await guild.channels.create({
        name: `ticket-${safeName}`,
        type: ChannelType.GuildText,
        parent: category.id,
        topic: `PLZONE_TICKET:${interaction.user.id}`,
        permissionOverwrites: permissions
      });

      const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('plzone_close_ticket')
          .setLabel('Zamknij ticket')
          .setEmoji('🔒')
          .setStyle(ButtonStyle.Danger)
      );

      const roleMentions = supportRoles.map(role => role.toString());

      const ticketEmbed = new EmbedBuilder()
        .setColor(PURPLE)
        .setTitle('🎫 TICKET PLZONE')
        .setDescription(
          `Witaj ${interaction.user}!\n\n` +
          'Opisz tutaj swój problem lub pytanie.\n' +
          'Administracja postara się jak najszybciej pomóc.\n\n' +
          '🔒 Gdy sprawa zostanie rozwiązana, kliknij przycisk zamykania.'
        )
        .setFooter({ text: 'PLZONE • Centrum Pomocy' })
        .setTimestamp();

      await ticketChannel.send({
        content: `${interaction.user} ${roleMentions.join(' ')}`,
        embeds: [ticketEmbed],
        components: [closeRow],
        allowedMentions: {
          users: [interaction.user.id],
          roles: supportRoles.map(role => role.id)
        }
      });

      return interaction.editReply({
        content: `✅ Twój ticket został utworzony: ${ticketChannel}`
      });
    }

    // ==================================
    // ZAMYKANIE TICKETA
    // ==================================

    if (
      interaction.isButton() &&
      interaction.customId === 'plzone_close_ticket'
    ) {
      const channel = interaction.channel;
      const guild = interaction.guild;

      if (
        !guild ||
        !channel ||
        !channel.topic?.startsWith('PLZONE_TICKET:')
      ) {
        return interaction.reply({
          content: '❌ To nie jest otwarty ticket.',
          ephemeral: true
        });
      }

      const ownerId = channel.topic.replace('PLZONE_TICKET:', '');
      const isOwner = interaction.user.id === ownerId;

      const canManage = interaction.memberPermissions?.has(
        PermissionFlagsBits.ManageChannels
      );

      const supportRoles = getSupportRoles(guild);

      const isSupport = supportRoles.some(role =>
        interaction.member.roles.cache.has(role.id)
      );

      if (!isOwner && !canManage && !isSupport) {
        return interaction.reply({
          content: '❌ Nie masz uprawnień do zamknięcia tego ticketu.',
          ephemeral: true
        });
      }

      await interaction.reply({
        content: '🔒 Ticket został zamknięty.',
        ephemeral: true
      });

      await channel.permissionOverwrites.edit(ownerId, {
        ViewChannel: false
      });

      await channel.setName(
        `zamkniety-${channel.name}`.slice(0, 100)
      );

      await channel.setTopic(`PLZONE_CLOSED_TICKET:${ownerId}`);

      console.log(`Zamknięto ticket: ${channel.name}`);
      return;
    }

    if (!interaction.isChatInputCommand()) return;

    const name = interaction.commandName;

    // ==================================
    // USTAWIANIE KANAŁU DZIENNEJ TOPKI
    // ==================================

    if (name === 'ustaw-topke') {
      if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({
          content: '❌ Nie masz uprawnień do ustawiania TOPKI!',
          ephemeral: true
        });
      }

      const channel = interaction.options.getChannel('kanal');

      dailyTopData.channelId = channel.id;
      saveDailyTop();

      return interaction.reply({
        content: `✅ Automatyczna dzienna TOPKA będzie publikowana na kanale ${channel}!`,
        ephemeral: true
      });
    }

    // ==================================
    // USTAWIANIE KANAŁU POZIOMÓW
    // ==================================

    if (name === 'ustaw-poziomy') {
      if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({
          content: '❌ Nie masz uprawnień do ustawiania kanału poziomów!',
          ephemeral: true
        });
      }

      const channel = interaction.options.getChannel('kanal');

      levelConfig[interaction.guildId] = channel.id;
      saveLevelConfig();

      return interaction.reply({
        content: `✅ Powiadomienia o nowych poziomach będą wysyłane na ${channel}!`,
        ephemeral: true
      });
    }

    // ==================================
    // POMOC
    // ==================================

    if (name === 'pomoc') {
      const embed = new EmbedBuilder()
        .setColor(PURPLE)
        .setTitle('📚 POMOC • PLZONE BOT')
        .setDescription(
          'Witaj w centrum pomocy PLZONE BOT! 💜\n' +
          'Poniżej znajdziesz wszystkie dostępne komendy i ich zastosowanie.'
        )
        .addFields(
          {
            name: '🛡️ MODERACJA',
            value:
              '`/mute` – wycisza użytkownika na określoną liczbę minut.\n' +
              '`/ban` – banuje wybranego użytkownika.',
            inline: false
          },
          {
            name: '📢 OGŁOSZENIA I REKLAMY',
            value:
              '`/reklama` – publikuje reklamę.\n' +
              '`/ogloszenie` – tworzy oficjalne ogłoszenie.',
            inline: false
          },
          {
            name: '🏆 XP I POZIOMY',
            value:
              '`/profil` – pokazuje profil XP.\n' +
              '`/ranking` – ranking TOP 10 XP.\n' +
              '`/poziom` – pokazuje poziom użytkownika.\n' +
              '`/xp` – pokazuje łączną liczbę XP.\n' +
              '`/ustaw-poziomy` – ustawia kanał powiadomień o awansach.',
            inline: false
          },
          {
            name: '💬 AKTYWNOŚĆ',
            value:
              '`/topka` – pokazuje dotychczasową TOP 10 wiadomości.\n' +
              '`/ustaw-topke` – wybiera kanał automatycznej dziennej TOPKI.\n' +
              'Automatyczna TOPKA publikuje się codziennie o 00:00.',
            inline: false
          },
          {
            name: '🎫 SYSTEM TICKETÓW',
            value:
              '`/ticket-setup` – tworzy panel ticketów.\n' +
              '`Otwórz ticket` – tworzy prywatne zgłoszenie.\n' +
              '`Zamknij ticket` – zamyka zgłoszenie.',
            inline: false
          },
          {
            name: '🤖 INFORMACJE',
            value:
              '`/info` – informacje o bocie.\n' +
              '`/pomoc` – wyświetla listę komend.',
            inline: false
          }
        )
        .setFooter({ text: 'PLZONE • Oficjalny BOT • Centrum pomocy' })
        .setTimestamp();

      return interaction.reply({
        embeds: [embed],
        ephemeral: true
      });
    }

    // ==================================
    // TOPKA WIADOMOŚCI - DOTYCHCZASOWA
    // ==================================

    if (name === 'topka') {
      const guildData = xpData[interaction.guildId] || {};

      const ranking = Object.entries(guildData)
        .filter(([, data]) => data.messages > 0)
        .sort((a, b) => b[1].messages - a[1].messages)
        .slice(0, 10);

      if (ranking.length === 0) {
        return interaction.reply({
          content: '💬 Ranking wiadomości jest jeszcze pusty. Zacznijcie pisać na PL ZONE!',
          ephemeral: true
        });
      }

      const medals = ['🥇', '🥈', '🥉'];

      const lines = await Promise.all(
        ranking.map(async ([userId, data], index) => {
          const member = await interaction.guild.members
            .fetch(userId)
            .catch(() => null);

          const username = member
            ? member.user.username
            : `Użytkownik ${userId}`;

          const place = medals[index] || `**${index + 1}.**`;

          return (
            `${place} **${username}**\n` +
            `┗ 💬 **${data.messages.toLocaleString('pl-PL')}** wiadomości`
          );
        })
      );

      const totalMessages = Object.values(guildData)
        .reduce((sum, data) => sum + (data.messages || 0), 0);

      const embed = new EmbedBuilder()
        .setColor(PURPLE)
        .setTitle('💬 TOP 10 • NAJAKTYWNIEJSI PL ZONE')
        .setDescription(
          '━━━━━━━━━━━━━━━━━━━━\n' +
          lines.join('\n\n') +
          '\n━━━━━━━━━━━━━━━━━━━━'
        )
        .addFields({
          name: '📊 Łączna liczba wiadomości',
          value: `**${totalMessages.toLocaleString('pl-PL')}**`,
          inline: false
        })
        .setFooter({
          text: 'PLZONE • Ranking aktywności'
        })
        .setTimestamp();

      return interaction.reply({
        embeds: [embed]
      });
    }

    // ==================================
    // INFO
    // ==================================

    if (name === 'info') {
      return interaction.reply({
        content: '💜 Jestem PLZONE BOT! Działam na serwerze PLZONE.',
        ephemeral: true
      });
    }

    // ==================================
    // MUTE
    // ==================================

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

    // ==================================
    // BAN
    // ==================================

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

      return interaction.reply(
        `🔨 ${user.tag} został zbanowany. Powód: ${reason}`
      );
    }

    // ==================================
    // REKLAMA
    // ==================================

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

    // ==================================
    // OGŁOSZENIE
    // ==================================

    if (name === 'ogloszenie') {
      const title = interaction.options.getString('tytul');
      const text = interaction.options.getString('tresc');

      const embed = new EmbedBuilder()
        .setColor(PURPLE)
        .setTitle(`📢 ${title}`)
        .setDescription(text)
        .setFooter({ text: 'PLZONE • Oficjalne ogłoszenie' })
        .setTimestamp();

      return interaction.reply({
        embeds: [embed],
        allowedMentions: { parse: [] }
      });
    }

    // ==================================
    // PROFIL
    // ==================================

    if (name === 'profil') {
      const user = interaction.options.getUser('uzytkownik') || interaction.user;
      const data = getUserData(interaction.guildId, user.id);
      const level = getLevel(data.xp);
      const progress = getProgress(data.xp);

      const embed = new EmbedBuilder()
        .setColor(PURPLE)
        .setTitle(`👤 PROFIL PLZONE • ${user.username}`)
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: '🏆 Poziom', value: `${level}`, inline: true },
          { name: '💎 Łączne XP', value: `${data.xp}`, inline: true },
          { name: '⭐ Do następnego poziomu', value: `${progress}/100`, inline: true },
          { name: '📊 Postęp', value: `${makeBar(progress)}\n${progress}%`, inline: false },
          { name: '💬 Wiadomości', value: `${data.messages}`, inline: true }
        )
        .setFooter({ text: 'PLZONE • System XP' });

      return interaction.reply({ embeds: [embed] });
    }

    // ==================================
    // POZIOM
    // ==================================

    if (name === 'poziom') {
      const user = interaction.options.getUser('uzytkownik') || interaction.user;
      const data = getUserData(interaction.guildId, user.id);

      return interaction.reply(
        `🏆 **${user.username}** ma poziom **${getLevel(data.xp)}**!`
      );
    }

    // ==================================
    // XP
    // ==================================

    if (name === 'xp') {
      const user = interaction.options.getUser('uzytkownik') || interaction.user;
      const data = getUserData(interaction.guildId, user.id);

      return interaction.reply(
        `💎 **${user.username}** ma łącznie **${data.xp} XP**!`
      );
    }

    // ==================================
    // RANKING XP
    // ==================================

    if (name === 'ranking') {
      const guildData = xpData[interaction.guildId] || {};

      const ranking = Object.entries(guildData)
        .sort((a, b) => b[1].xp - a[1].xp)
        .slice(0, 10);

      if (ranking.length === 0) {
        return interaction.reply(
          '📊 Ranking XP jest jeszcze pusty. Zacznij pisać na serwerze!'
        );
      }

      const lines = await Promise.all(
        ranking.map(async ([userId, data], index) => {
          const member = await interaction.guild.members
            .fetch(userId)
            .catch(() => null);

          const username = member
            ? member.user.username
            : `Użytkownik ${userId}`;

          const medals = ['🥇', '🥈', '🥉'];

          return `${medals[index] || `**${index + 1}.**`} **${username}** — poziom ${getLevel(data.xp)} • ${data.xp} XP`;
        })
      );

      const embed = new EmbedBuilder()
        .setColor(PURPLE)
        .setTitle('🏆 RANKING PLZONE')
        .setDescription(lines.join('\n'))
        .setFooter({ text: 'PLZONE • TOP 10 użytkowników' })
        .setTimestamp();

      return interaction.reply({ embeds: [embed] });
    }

    // ==================================
    // PANEL TICKETÓW
    // ==================================

    if (name === 'ticket-setup') {
      if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({
          content: '❌ Nie masz uprawnień do tworzenia panelu ticketów!',
          ephemeral: true
        });
      }

      const embed = new EmbedBuilder()
        .setColor(PURPLE)
        .setTitle('🎫 CENTRUM POMOCY PL ZONE')
        .setDescription(
          'Masz problem lub potrzebujesz pomocy?\n\n' +
          'Kliknij przycisk poniżej, aby otworzyć prywatny ticket.\n\n' +
          '🔒 Zgłoszenie będzie widoczne dla Ciebie i obsługi serwera.'
        )
        .setFooter({ text: 'PLZONE • Centrum Pomocy' });

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('plzone_open_ticket')
          .setLabel('Otwórz ticket')
          .setEmoji('🎫')
          .setStyle(ButtonStyle.Primary)
      );

      await interaction.channel.send({
        embeds: [embed],
        components: [row]
      });

      return interaction.reply({
        content: '✅ Panel ticketów został utworzony!',
        ephemeral: true
      });
    }

  } catch (error) {
    console.error('Błąd interakcji:', error);

    const errorMessage = {
      content: '❌ Wystąpił błąd podczas wykonywania komendy.',
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(errorMessage).catch(() => {});
    } else {
      await interaction.reply(errorMessage).catch(() => {});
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
