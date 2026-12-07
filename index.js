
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

// ======================================
// PLZONE BOT - USTAWIENIA
// ======================================

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  throw new Error('Brakuje DISCORD_TOKEN, CLIENT_ID lub GUILD_ID!');
}

// ======================================
// KOMENDY BOTA
// ======================================

const commands = [

  // MUTE
  new SlashCommandBuilder()
    .setName('mute')
    .setDescription('Wycisz użytkownika')
    .addUserOption(o =>
      o.setName('uzytkownik')
        .setDescription('Kogo wyciszyć?')
        .setRequired(true))
    .addIntegerOption(o =>
      o.setName('minuty')
        .setDescription('Czas wyciszenia w minutach')
        .setMinValue(1)
        .setMaxValue(40320)
        .setRequired(true))
    .addStringOption(o =>
      o.setName('powod')
        .setDescription('Powód wyciszenia')),

  // BAN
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

  // REKLAMA
  new SlashCommandBuilder()
    .setName('reklama')
    .setDescription('Wyślij reklamę na kanał')
    .addStringOption(o =>
      o.setName('tresc')
        .setDescription('Treść reklamy')
        .setRequired(true)),

  // OGLOSZENIE
  new SlashCommandBuilder()
    .setName('ogloszenie')
    .setDescription('Opublikuj oficjalne ogłoszenie PLZONE')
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

  // INFO
  new SlashCommandBuilder()
    .setName('info')
    .setDescription('Informacje o PLZONE BOT')

].map(command => command.toJSON());

// ======================================
// URUCHOMIENIE BOTA
// ======================================

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

client.once(Events.ClientReady, bot => {
  console.log(`PLZONE BOT działa jako ${bot.user.tag}!`);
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

      return interaction.reply(
        `🔨 ${user.tag} został zbanowany. Powód: ${reason}`
      );
    }

    // REKLAMA
    if (name === 'reklama') {

      if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({
          content: '❌ Nie masz uprawnień do publikowania reklam!',
          ephemeral: true
        });
      }

      const text = interaction.options.getString('tresc');

      return interaction.reply({
        content: `📢 **REKLAMA PLZONE**\n\n${text}`,
        allowedMentions: { parse: [] }
      });
    }

    // OGLOSZENIE
    if (name === 'ogloszenie') {

      const member = await interaction.guild.members.fetch(interaction.user.id);

      const allowed = member.roles.cache.some(role =>
        role.name === 'Owner' || role.name === 'Co Owner'
      );

      if (!allowed) {
        return interaction.reply({
          content: '❌ Tylko Owner i Co Owner mogą publikować ogłoszenia!',
          ephemeral: true
        });
      }

      const title = interaction.options.getString('tytul');
      const text = interaction.options.getString('tresc');

      const announcement = new EmbedBuilder()
        .setColor(0xA020F0)
        .setTitle(`📢 ${title}`)
        .setDescription(text)
        .setFooter({
          text: 'PLZONE • Oficjalne ogłoszenie'
        })
        .setTimestamp();

      return interaction.reply({
        embeds: [announcement],
        allowedMentions: { parse: [] }
      });
    }

  } catch (error) {

    console.error(error);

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


