
require('dotenv').config();

const { REST, Routes, SlashCommandBuilder, ChannelType } = require('discord.js');

const commands = [
  // MODERATION
  new SlashCommandBuilder().setName('say').setDescription('Send a custom message')
    .addStringOption(o => o.setName('message').setDescription('Message').setRequired(true)),

  new SlashCommandBuilder().setName('warn').setDescription('Warn a member')
    .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(true)),

  new SlashCommandBuilder().setName('warnings').setDescription('View member warnings')
    .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true)),

  new SlashCommandBuilder().setName('clearwarnings').setDescription('Clear member warnings')
    .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true)),

  new SlashCommandBuilder().setName('removewarn').setDescription('Remove a warning')
    .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true))
    .addIntegerOption(o => o.setName('number').setDescription('Warning number').setRequired(true)),

  new SlashCommandBuilder().setName('timeout').setDescription('Timeout a member')
    .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true))
    .addIntegerOption(o => o.setName('minutes').setDescription('Minutes').setRequired(true).setMinValue(1).setMaxValue(40320))
    .addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(false)),

  new SlashCommandBuilder().setName('untimeout').setDescription('Remove a timeout')
    .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true)),

  new SlashCommandBuilder().setName('kick').setDescription('Kick a member')
    .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(false)),

  new SlashCommandBuilder().setName('ban').setDescription('Ban a member')
    .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(false)),

  new SlashCommandBuilder().setName('purge').setDescription('Delete messages')
    .addIntegerOption(o => o.setName('amount').setDescription('Amount').setRequired(true).setMinValue(1).setMaxValue(100)),

  // STAFF MANAGEMENT
  new SlashCommandBuilder().setName('promote').setDescription('Promote an employee')
    .addUserOption(o => o.setName('user').setDescription('Employee').setRequired(true))
    .addRoleOption(o => o.setName('role').setDescription('New management role').setRequired(true)),

  new SlashCommandBuilder().setName('demote').setDescription('Remove a management role')
    .addUserOption(o => o.setName('user').setDescription('Employee').setRequired(true))
    .addRoleOption(o => o.setName('role').setDescription('Role to remove').setRequired(true)),

  new SlashCommandBuilder().setName('role').setDescription('Manage a member role')
    .addSubcommand(s => s.setName('add').setDescription('Add a role')
      .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Role').setRequired(true)))
    .addSubcommand(s => s.setName('remove').setDescription('Remove a role')
      .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Role').setRequired(true))),

  new SlashCommandBuilder().setName('staffinfo').setDescription('View employee information')
    .addUserOption(o => o.setName('user').setDescription('Employee').setRequired(true)),

  new SlashCommandBuilder().setName('stafflist').setDescription('View NorthPoint staff'),

  // REPORTS AND LOGS
  new SlashCommandBuilder().setName('modlogs').setDescription('View moderation history')
    .addUserOption(o => o.setName('user').setDescription('Member').setRequired(true)),

  new SlashCommandBuilder().setName('stafflogs').setDescription('View staff activity')
    .addUserOption(o => o.setName('user').setDescription('Staff member').setRequired(false)),

  new SlashCommandBuilder().setName('report').setDescription('Report a member')
    .addUserOption(o => o.setName('user').setDescription('Member being reported').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Report details').setRequired(true)),

  new SlashCommandBuilder().setName('case').setDescription('Look up a moderation case')
    .addIntegerOption(o => o.setName('id').setDescription('Case number').setRequired(true)),

  // TRANSPORTATION
  new SlashCommandBuilder().setName('route').setDescription('Manage transportation routes')
    .addSubcommand(s => s.setName('add').setDescription('Add a route')
      .addStringOption(o => o.setName('name').setDescription('Route name').setRequired(true))
      .addStringOption(o => o.setName('driver').setDescription('Driver user ID').setRequired(true))
      .addStringOption(o => o.setName('bus').setDescription('Bus number').setRequired(true))
      .addStringOption(o => o.setName('details').setDescription('Route details').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('List routes'))
    .addSubcommand(s => s.setName('remove').setDescription('Remove a route')
      .addIntegerOption(o => o.setName('id').setDescription('Route ID').setRequired(true))),

  new SlashCommandBuilder().setName('driverinfo').setDescription('View driver information')
    .addUserOption(o => o.setName('user').setDescription('Driver').setRequired(true)),

  new SlashCommandBuilder().setName('dispatch').setDescription('Send a dispatch update')
    .addStringOption(o => o.setName('message').setDescription('Dispatch message').setRequired(true)),

  new SlashCommandBuilder().setName('fleet').setDescription('Manage the bus fleet')
    .addSubcommand(s => s.setName('add').setDescription('Add a bus')
      .addStringOption(o => o.setName('bus').setDescription('Bus number').setRequired(true))
      .addStringOption(o => o.setName('model').setDescription('Bus model').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('List buses'))
    .addSubcommand(s => s.setName('update').setDescription('Update bus status')
      .addStringOption(o => o.setName('bus').setDescription('Bus number').setRequired(true))
      .addStringOption(o => o.setName('status').setDescription('New status').setRequired(true))),

  new SlashCommandBuilder().setName('announcement').setDescription('Post a company announcement')
    .addChannelOption(o => o.setName('channel').setDescription('Announcement channel').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(o => o.setName('message').setDescription('Announcement').setRequired(true)),

  // UTILITIES
  new SlashCommandBuilder().setName('embed').setDescription('Send a formatted embed')
    .addChannelOption(o => o.setName('channel').setDescription('Destination channel').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(o => o.setName('title').setDescription('Embed title').setRequired(true))
    .addStringOption(o => o.setName('description').setDescription('Embed description').setRequired(true)),

  new SlashCommandBuilder().setName('poll').setDescription('Create a two-option poll')
    .addChannelOption(o => o.setName('channel').setDescription('Poll channel').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(o => o.setName('question').setDescription('Poll question').setRequired(true))
    .addStringOption(o => o.setName('option1').setDescription('First option').setRequired(true))
    .addStringOption(o => o.setName('option2').setDescription('Second option').setRequired(true)),

  new SlashCommandBuilder().setName('userinfo').setDescription('View Discord user information')
    .addUserOption(o => o.setName('user').setDescription('User').setRequired(true)),

  new SlashCommandBuilder().setName('serverinfo').setDescription('View server information'),

  new SlashCommandBuilder().setName('help').setDescription('View NorthPoint bot commands')
].map(command => command.toJSON());

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

(async () => {
  try {
    console.log('Registering NorthPoint command system...');

    await rest.put(
      Routes.applicationGuildCommands(
        process.env.CLIENT_ID,
        process.env.GUILD_ID
      ),
      { body: commands }
    );

    console.log(`Successfully registered ${commands.length} NorthPoint commands!`);
  } catch (error) {
    console.error('Command registration failed:', error);
  }
})();
