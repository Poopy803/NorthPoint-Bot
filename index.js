
require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  PermissionsBitField
} = require('discord.js');

const db = require('./database');
const config = require('./config');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

// NORTHPOINT MANAGEMENT ROLES
const staffRanks = {
  [config.roles.owner]: 100,
  [config.roles.coOwner]: 90,
  [config.roles.executiveDirector]: 80,
  [config.roles.operationsDirector]: 70,
  [config.roles.hrDirector]: 70,
  [config.roles.operationsManager]: 60,
  [config.roles.hrManager]: 60,
  [config.roles.supervisor]: 50
};

const fullModeration = [
  config.roles.owner,
  config.roles.coOwner,
  config.roles.executiveDirector,
  config.roles.hrDirector
];

const operationsManagement = [
  config.roles.owner,
  config.roles.coOwner,
  config.roles.executiveDirector,
  config.roles.operationsDirector,
  config.roles.operationsManager,
  config.roles.supervisor
];

const managementRoles = Object.keys(staffRanks);

function hasAnyRole(member, roles) {
  return roles.some(role => role && member.roles.cache.has(role));
}

function isFullManagement(member) {
  return hasAnyRole(member, fullModeration);
}

function isOperationsManagement(member) {
  return hasAnyRole(member, operationsManagement);
}

function getStaffLevel(member) {
  return Math.max(
    0,
    ...member.roles.cache.map(role => staffRanks[role.id] || 0)
  );
}

async function getMember(guild, user) {
  return guild.members.fetch(user.id).catch(() => null);
}

async function logStaffAction(staffId, action, details) {
  db.prepare(`
    INSERT INTO staff_logs (staff_id, action, details)
    VALUES (?, ?, ?)
  `).run(staffId, action, details);
}

async function logModeration(userId, moderatorId, action, reason) {
  const result = db.prepare(`
    INSERT INTO moderation_cases (user_id, moderator_id, action, reason)
    VALUES (?, ?, ?, ?)
  `).run(userId, moderatorId, action, reason || 'No reason provided');

  return result.lastInsertRowid;
}

async function sendModerationLog(guild, message) {
  const channelId = config.moderation.moderationLogChannel;
  if (!channelId) return;

  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (channel && channel.isTextBased()) {
    await channel.send({
      content: message,
      allowedMentions: { parse: [] }
    }).catch(() => {});
  }
}

async function requireRole(interaction, roles, message) {
  if (!hasAnyRole(interaction.member, roles)) {
    await interaction.reply({
      content: message || 'You do not have permission to use this command.',
      ephemeral: true
    });
    return false;
  }

  return true;
}

async function checkTarget(interaction, target) {
  const actorLevel = getStaffLevel(interaction.member);
  const targetLevel = getStaffLevel(target);

  if (target.id === interaction.user.id) {
    await interaction.reply({
      content: 'You cannot use this command on yourself.',
      ephemeral: true
    });
    return false;
  }

  if (targetLevel >= actorLevel) {
    await interaction.reply({
      content: 'You cannot manage a member with an equal or higher staff rank.',
      ephemeral: true
    });
    return false;
  }

  return true;
}

function shorten(text, max = 900) {
  if (!text) return 'None provided';
  return text.length > max ? text.slice(0, max - 3) + '...' : text;
}

client.once('ready', () => {
  console.log(`${client.user.tag} is online!`);
  console.log('NorthPoint command system is ready.');
});

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const command = interaction.commandName;

  try {
    // MODERATION: SAY
    if (command === 'say') {
      if (!await requireRole(interaction, fullModeration)) return;

      const message = interaction.options.getString('message');

      await interaction.channel.send({
        content: message,
        allowedMentions: { parse: [] }
      });

      await logStaffAction(interaction.user.id, 'Used Say', message);

      return interaction.reply({
        content: 'Your message has been sent.',
        ephemeral: true
      });
    }

    // MODERATION: WARN
    if (command === 'warn') {
      if (!await requireRole(interaction, Object.values(config.roles))) return;

      const user = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason');
      const member = await getMember(interaction.guild, user);

      if (!member) {
        return interaction.reply({
          content: 'That member is not in this server.',
          ephemeral: true
        });
      }

      if (!await checkTarget(interaction, member)) return;

      db.prepare(`
        INSERT INTO warnings (user_id, moderator_id, reason)
        VALUES (?, ?, ?)
      `).run(user.id, interaction.user.id, reason);

      const caseId = await logModeration(
        user.id,
        interaction.user.id,
        'Warning',
        reason
      );

      await logStaffAction(
        interaction.user.id,
        'Issued Warning',
        `User: ${user.tag} | Reason: ${reason}`
      );

      await sendModerationLog(
        interaction.guild,
        `⚠️ **Warning issued**\nMember: ${user.tag}\nModerator: ${interaction.user.tag}\nCase: #${caseId}\nReason: ${reason}`
      );

      return interaction.reply({
        content: `⚠️ **${user.tag}** has been warned. Case #${caseId}.`,
        ephemeral: true
      });
    }

    // MODERATION: WARNINGS
    if (command === 'warnings') {
      if (!await requireRole(interaction, Object.values(config.roles))) return;

      const user = interaction.options.getUser('user');
      const warnings = db.prepare(`
        SELECT * FROM warnings
        WHERE user_id = ?
        ORDER BY id ASC
      `).all(user.id);

      if (!warnings.length) {
        return interaction.reply({
          content: `${user.tag} has no recorded warnings.`,
          ephemeral: true
        });
      }

      const description = warnings.map((warning, index) =>
        `**${index + 1}.** ID: ${warning.id}\nReason: ${warning.reason}\nModerator: <@${warning.moderator_id}>`
      ).join('\n\n');

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle(`Warnings — ${user.tag}`)
            .setDescription(shorten(description, 4000))
            .setColor(0xE0A526)
        ],
        ephemeral: true
      });
    }

    // MODERATION: CLEAR WARNINGS
    if (command === 'clearwarnings') {
      if (!await requireRole(interaction, fullModeration)) return;

      const user = interaction.options.getUser('user');

      const result = db.prepare(
        'DELETE FROM warnings WHERE user_id = ?'
      ).run(user.id);

      await logModeration(
        user.id,
        interaction.user.id,
        'Warnings Cleared',
        `Cleared ${result.changes} warning(s)`
      );

      await logStaffAction(
        interaction.user.id,
        'Cleared Warnings',
        `User: ${user.tag} | Count: ${result.changes}`
      );

      return interaction.reply({
        content: `Cleared ${result.changes} warning(s) for ${user.tag}.`,
        ephemeral: true
      });
    }

    // MODERATION: REMOVE WARNING
    if (command === 'removewarn') {
      if (!await requireRole(interaction, fullModeration)) return;

      const user = interaction.options.getUser('user');
      const number = interaction.options.getInteger('number');

      const warnings = db.prepare(`
        SELECT * FROM warnings
        WHERE user_id = ?
        ORDER BY id ASC
      `).all(user.id);

      const warning = warnings[number - 1];

      if (!warning) {
        return interaction.reply({
          content: 'That warning number does not exist.',
          ephemeral: true
        });
      }

      db.prepare('DELETE FROM warnings WHERE id = ?').run(warning.id);

      await logStaffAction(
        interaction.user.id,
        'Removed Warning',
        `User: ${user.tag} | Warning ID: ${warning.id}`
      );

      return interaction.reply({
        content: `Removed warning #${number} from ${user.tag}.`,
        ephemeral: true
      });
    }

    // MODERATION: TIMEOUT
    if (command === 'timeout') {
      if (!await requireRole(interaction, Object.values(config.roles))) return;

      const user = interaction.options.getUser('user');
      const minutes = interaction.options.getInteger('minutes');
      const reason = interaction.options.getString('reason') || 'No reason provided';
      const member = await getMember(interaction.guild, user);

      if (!member) {
        return interaction.reply({
          content: 'That member is not in this server.',
          ephemeral: true
        });
      }

      if (!await checkTarget(interaction, member)) return;

      if (!member.moderatable) {
        return interaction.reply({
          content: 'I cannot timeout that member. Check my role position and permissions.',
          ephemeral: true
        });
      }

      await member.timeout(minutes * 60 * 1000, reason);

      const caseId = await logModeration(
        user.id,
        interaction.user.id,
        'Timeout',
        `${minutes} minutes — ${reason}`
      );

      await logStaffAction(
        interaction.user.id,
        'Timed Out Member',
        `User: ${user.tag} | Minutes: ${minutes} | Reason: ${reason}`
      );

      await sendModerationLog(
        interaction.guild,
        `⏳ **Timeout issued**\nMember: ${user.tag}\nModerator: ${interaction.user.tag}\nDuration: ${minutes} minutes\nCase: #${caseId}\nReason: ${reason}`
      );

      return interaction.reply({
        content: `${user.tag} has been timed out for ${minutes} minute(s). Case #${caseId}.`,
        ephemeral: true
      });
    }

    // MODERATION: UNTIMEOUT
    if (command === 'untimeout') {
      if (!await requireRole(interaction, Object.values(config.roles))) return;

      const user = interaction.options.getUser('user');
      const member = await getMember(interaction.guild, user);

      if (!member) {
        return interaction.reply({
          content: 'That member is not in this server.',
          ephemeral: true
        });
      }

      if (!await checkTarget(interaction, member)) return;

      if (!member.moderatable) {
        return interaction.reply({
          content: 'I cannot remove that timeout. Check my role position and permissions.',
          ephemeral: true
        });
      }

      await member.timeout(null, `Timeout removed by ${interaction.user.tag}`);

      const caseId = await logModeration(
        user.id,
        interaction.user.id,
        'Timeout Removed',
        'Timeout removed'
      );

      await logStaffAction(
        interaction.user.id,
        'Removed Timeout',
        `User: ${user.tag}`
      );

      return interaction.reply({
        content: `Timeout removed for ${user.tag}. Case #${caseId}.`,
        ephemeral: true
      });
    }

    // MODERATION: KICK
    if (command === 'kick') {
      if (!await requireRole(interaction, fullModeration)) return;

      const user = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason') || 'No reason provided';
      const member = await getMember(interaction.guild, user);

      if (!member) {
        return interaction.reply({
          content: 'That member is not in this server.',
          ephemeral: true
        });
      }

      if (!await checkTarget(interaction, member)) return;

      if (!member.kickable) {
        return interaction.reply({
          content: 'I cannot kick that member. Check my role position and permissions.',
          ephemeral: true
        });
      }

      await member.kick(reason);

      const caseId = await logModeration(
        user.id,
        interaction.user.id,
        'Kick',
        reason
      );

      await logStaffAction(
        interaction.user.id,
        'Kicked Member',
        `User: ${user.tag} | Reason: ${reason}`
      );

      await sendModerationLog(
        interaction.guild,
        `👢 **Member kicked**\nMember: ${user.tag}\nModerator: ${interaction.user.tag}\nCase: #${caseId}\nReason: ${reason}`
      );

      return interaction.reply({
        content: `${user.tag} has been kicked. Case #${caseId}.`,
        ephemeral: true
      });
    }

    // MODERATION: BAN
    if (command === 'ban') {
      if (!await requireRole(interaction, fullModeration)) return;

      const user = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason') || 'No reason provided';
      const member = await getMember(interaction.guild, user);

      if (!member) {
        return interaction.reply({
          content: 'That member is not in this server.',
          ephemeral: true
        });
      }

      if (!await checkTarget(interaction, member)) return;

      if (!member.bannable) {
        return interaction.reply({
          content: 'I cannot ban that member. Check my role position and permissions.',
          ephemeral: true
        });
      }

      await member.ban({ reason });

      const caseId = await logModeration(
        user.id,
        interaction.user.id,
        'Ban',
        reason
      );

      await logStaffAction(
        interaction.user.id,
        'Banned Member',
        `User: ${user.tag} | Reason: ${reason}`
      );

      await sendModerationLog(
        interaction.guild,
        `🔨 **Member banned**\nMember: ${user.tag}\nModerator: ${interaction.user.tag}\nCase: #${caseId}\nReason: ${reason}`
      );

      return interaction.reply({
        content: `${user.tag} has been banned. Case #${caseId}.`,
        ephemeral: true
      });
    }

    // MODERATION: PURGE
    if (command === 'purge') {
      if (!await requireRole(interaction, Object.values(config.roles))) return;

      if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageMessages)) {
        return interaction.reply({
          content: 'You need the Manage Messages permission.',
          ephemeral: true
        });
      }

      const amount = interaction.options.getInteger('amount');
      const deleted = await interaction.channel.bulkDelete(amount, true);

      await logStaffAction(
        interaction.user.id,
        'Purged Messages',
        `Deleted ${deleted.size} messages in #${interaction.channel.name}`
      );

      return interaction.reply({
        content: `Deleted ${deleted.size} message(s).`,
        ephemeral: true
      });
    }

    // STAFF: PROMOTE
    if (command === 'promote') {
      if (!await requireRole(interaction, fullModeration)) return;

      const user = interaction.options.getUser('user');
      const role = interaction.options.getRole('role');
      const member = await getMember(interaction.guild, user);

      if (!member) {
        return interaction.reply({
          content: 'That employee is not in this server.',
          ephemeral: true
        });
      }

      if (!managementRoles.includes(role.id)) {
        return interaction.reply({
          content: 'That role is not an approved NorthPoint management role.',
          ephemeral: true
        });
      }

      if (!await checkTarget(interaction, member)) return;

      if (getStaffLevel(interaction.member) <= (staffRanks[role.id] || 0)) {
        return interaction.reply({
          content: 'You cannot assign a role equal to or above your staff rank.',
          ephemeral: true
        });
      }

      if (role.position >= interaction.guild.members.me.roles.highest.position) {
        return interaction.reply({
          content: 'My highest role must be above the role you are assigning.',
          ephemeral: true
        });
      }

      await member.roles.add(role);

      db.prepare(`
        INSERT INTO employees (user_id, username, position)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          username = excluded.username,
          position = excluded.position
      `).run(user.id, user.username, role.name);

      await logStaffAction(
        interaction.user.id,
        'Promoted Employee',
        `User: ${user.tag} | New position: ${role.name}`
      );

      return interaction.reply({
        content: `${user.tag} has been promoted to **${role.name}**.`,
        ephemeral: true
      });
    }

    // STAFF: DEMOTE
    if (command === 'demote') {
      if (!await requireRole(interaction, fullModeration)) return;

      const user = interaction.options.getUser('user');
      const role = interaction.options.getRole('role');
      const member = await getMember(interaction.guild, user);

      if (!member) {
        return interaction.reply({
          content: 'That employee is not in this server.',
          ephemeral: true
        });
      }

      if (!managementRoles.includes(role.id)) {
        return interaction.reply({
          content: 'That is not an approved NorthPoint management role.',
          ephemeral: true
        });
      }

      if (!member.roles.cache.has(role.id)) {
        return interaction.reply({
          content: 'That member does not have this role.',
          ephemeral: true
        });
      }

      if (!await checkTarget(interaction, member)) return;

      if (getStaffLevel(interaction.member) <= (staffRanks[role.id] || 0)) {
        return interaction.reply({
          content: 'You cannot remove a role equal to or above your staff rank.',
          ephemeral: true
        });
      }

      await member.roles.remove(role);

      const remainingRole = member.roles.cache
        .filter(r => managementRoles.includes(r.id))
        .sort((a, b) => (staffRanks[b.id] || 0) - (staffRanks[a.id] || 0))
        .first();

      db.prepare(`
        INSERT INTO employees (user_id, username, position)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          username = excluded.username,
          position = excluded.position
      `).run(user.id, user.username, remainingRole?.name || 'Employee');

      await logStaffAction(
        interaction.user.id,
        'Demoted Employee',
        `User: ${user.tag} | Removed position: ${role.name}`
      );

      return interaction.reply({
        content: `Removed **${role.name}** from ${user.tag}.`,
        ephemeral: true
      });
    }

    // STAFF: ROLE ADD / REMOVE
    if (command === 'role') {
      if (!await requireRole(interaction, fullModeration)) return;

      const subcommand = interaction.options.getSubcommand();
      const user = interaction.options.getUser('user');
      const role = interaction.options.getRole('role');
      const member = await getMember(interaction.guild, user);

      if (!member) {
        return interaction.reply({
          content: 'That member is not in this server.',
          ephemeral: true
        });
      }

      if (role.id === interaction.guild.id || role.managed) {
        return interaction.reply({
          content: 'That role cannot be managed with this command.',
          ephemeral: true
        });
      }

      if (role.position >= interaction.guild.members.me.roles.highest.position) {
        return interaction.reply({
          content: 'My highest role must be above that role.',
          ephemeral: true
        });
      }

      if (role.position >= interaction.member.roles.highest.position) {
        return interaction.reply({
          content: 'You cannot manage a role equal to or above your highest role.',
          ephemeral: true
        });
      }

      if (getStaffLevel(member) >= getStaffLevel(interaction.member)) {
        return interaction.reply({
          content: 'You cannot manage the roles of an equal or higher-ranking staff member.',
          ephemeral: true
        });
      }

      if (subcommand === 'add') {
        await member.roles.add(role);
      } else {
        await member.roles.remove(role);
      }

      await logStaffAction(
        interaction.user.id,
        `Role ${subcommand}`,
        `User: ${user.tag} | Role: ${role.name}`
      );

      return interaction.reply({
        content: `${role.name} has been ${subcommand === 'add' ? 'added to' : 'removed from'} ${user.tag}.`,
        ephemeral: true
      });
    }

    // STAFF: STAFF INFO
    if (command === 'staffinfo') {
      if (!await requireRole(interaction, Object.values(config.roles))) return;

      const user = interaction.options.getUser('user');
      const employee = db.prepare(
        'SELECT * FROM employees WHERE user_id = ?'
      ).get(user.id);

      const member = await getMember(interaction.guild, user);
      const roles = member
        ? member.roles.cache.filter(r => r.id !== interaction.guild.id).map(r => r.name).join(', ')
        : 'Not in server';

      const embed = new EmbedBuilder()
        .setTitle(`NorthPoint Employee — ${user.tag}`)
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: 'Position', value: employee?.position || 'Not recorded', inline: true },
          { name: 'Department', value: employee?.department || 'Not recorded', inline: true },
          { name: 'Status', value: employee?.status || 'Not recorded', inline: true },
          { name: 'Discord Roles', value: shorten(roles, 900) }
        )
        .setColor(0x17365D);

      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // STAFF: STAFF LIST
    if (command === 'stafflist') {
      if (!await requireRole(interaction, Object.values(config.roles))) return;

      const employees = db.prepare(`
        SELECT * FROM employees
        WHERE status = 'Active'
        ORDER BY position ASC
        LIMIT 40
      `).all();

      if (!employees.length) {
        return interaction.reply({
          content: 'No employee records have been added to the database yet. Employees are added when promoted.',
          ephemeral: true
        });
      }

      const list = employees.map(e =>
        `• <@${e.user_id}> — **${e.position}**`
      ).join('\n');

      const embed = new EmbedBuilder()
        .setTitle('NorthPoint Staff Directory')
        .setDescription(list)
        .setColor(0x17365D);

      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // LOGS: MODERATION HISTORY
    if (command === 'modlogs') {
      if (!await requireRole(interaction, Object.values(config.roles))) return;

      const user = interaction.options.getUser('user');
      const cases = db.prepare(`
        SELECT * FROM moderation_cases
        WHERE user_id = ?
        ORDER BY id DESC
        LIMIT 10
      `).all(user.id);

      if (!cases.length) {
        return interaction.reply({
          content: 'No moderation cases found for that member.',
          ephemeral: true
        });
      }

      const description = cases.map(c =>
        `**Case #${c.id} — ${c.action}**\nModerator: <@${c.moderator_id}>\nReason: ${c.reason}\nDate: ${c.created_at}`
      ).join('\n\n');

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle(`Moderation History — ${user.tag}`)
            .setDescription(shorten(description, 4000))
            .setColor(0x17365D)
        ],
        ephemeral: true
      });
    }

    // LOGS: STAFF ACTIVITY
    if (command === 'stafflogs') {
      if (!await requireRole(interaction, fullModeration)) return;

      const user = interaction.options.getUser('user');
      const logs = user
        ? db.prepare(`
            SELECT * FROM staff_logs
            WHERE staff_id = ?
            ORDER BY id DESC LIMIT 15
          `).all(user.id)
        : db.prepare(`
            SELECT * FROM staff_logs
            ORDER BY id DESC LIMIT 15
          `).all();

      if (!logs.length) {
        return interaction.reply({
          content: 'No staff activity has been recorded.',
          ephemeral: true
        });
      }

      const description = logs.map(log =>
        `**#${log.id} — ${log.action}**\nStaff: <@${log.staff_id}>\n${log.details || 'No details'}\n${log.created_at}`
      ).join('\n\n');

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle('NorthPoint Staff Activity')
            .setDescription(shorten(description, 4000))
            .setColor(0x17365D)
        ],
        ephemeral: true
      });
    }

    // REPORT: SUBMIT A MEMBER REPORT
    if (command === 'report') {
      const user = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason');

      if (user.id === interaction.user.id || user.bot) {
        return interaction.reply({
          content: 'You cannot report yourself or a bot.',
          ephemeral: true
        });
      }

      const result = db.prepare(`
        INSERT INTO reports (reporter_id, reported_id, reason)
        VALUES (?, ?, ?)
      `).run(interaction.user.id, user.id, reason);

      await sendModerationLog(
        interaction.guild,
        `📩 **New member report #${result.lastInsertRowid}**\nReporter: ${interaction.user.tag}\nReported member: ${user.tag}\nDetails: ${reason}`
      );

      return interaction.reply({
        content: `Your report has been submitted. Report #${result.lastInsertRowid}.`,
        ephemeral: true
      });
    }

    // REPORTS: LOOK UP CASE
    if (command === 'case') {
      if (!await requireRole(interaction, Object.values(config.roles))) return;

      const id = interaction.options.getInteger('id');
      const record = db.prepare(
        'SELECT * FROM moderation_cases WHERE id = ?'
      ).get(id);

      if (!record) {
        return interaction.reply({
          content: 'No moderation case exists with that ID.',
          ephemeral: true
        });
      }

      const embed = new EmbedBuilder()
        .setTitle(`Moderation Case #${record.id}`)
        .addFields(
          { name: 'Member', value: `<@${record.user_id}>`, inline: true },
          { name: 'Moderator', value: `<@${record.moderator_id}>`, inline: true },
          { name: 'Action', value: record.action, inline: true },
          { name: 'Reason', value: record.reason || 'No reason provided' },
          { name: 'Date', value: record.created_at }
        )
        .setColor(0x17365D);

      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // TRANSPORTATION: ROUTES
    if (command === 'route') {
      if (!await requireRole(interaction, operationsManagement)) return;

      const subcommand = interaction.options.getSubcommand();

      if (subcommand === 'add') {
        const name = interaction.options.getString('name');
        const driverId = interaction.options.getString('driver');
        const bus = interaction.options.getString('bus');
        const details = interaction.options.getString('details');

        const driver = await interaction.guild.members.fetch(driverId).catch(() => null);

        if (!driver) {
          return interaction.reply({
            content: 'I could not find that driver in this server. Check the Discord user ID.',
            ephemeral: true
          });
        }

        const result = db.prepare(`
          INSERT INTO routes (route_name, driver_id, bus_number, details)
          VALUES (?, ?, ?, ?)
        `).run(name, driverId, bus, details);

        await logStaffAction(
          interaction.user.id,
          'Added Route',
          `Route #${result.lastInsertRowid}: ${name}`
        );

        return interaction.reply({
          content: `Route **${name}** has been added. Route ID: #${result.lastInsertRowid}.`,
          ephemeral: true
        });
      }

      if (subcommand === 'list') {
        const routes = db.prepare(
          'SELECT * FROM routes ORDER BY id ASC LIMIT 30'
        ).all();

        if (!routes.length) {
          return interaction.reply({
            content: 'No routes have been added yet.',
            ephemeral: true
          });
        }

        const description = routes.map(r =>
          `**#${r.id} — ${r.route_name}**\nDriver: ${r.driver_id ? `<@${r.driver_id}>` : 'Unassigned'}\nBus: ${r.bus_number || 'Unassigned'}\nDetails: ${r.details || 'None'}\nStatus: ${r.status}`
        ).join('\n\n');

        return interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setTitle('NorthPoint Route Directory')
              .setDescription(shorten(description, 4000))
              .setColor(0x17365D)
          ],
          ephemeral: true
        });
      }

      if (subcommand === 'remove') {
        const id = interaction.options.getInteger('id');
        const result = db.prepare(
          'DELETE FROM routes WHERE id = ?'
        ).run(id);

        if (!result.changes) {
          return interaction.reply({
            content: 'That route ID does not exist.',
            ephemeral: true
          });
        }

        await logStaffAction(
          interaction.user.id,
          'Removed Route',
          `Route ID: ${id}`
        );

        return interaction.reply({
          content: `Route #${id} has been removed.`,
          ephemeral: true
        });
      }
    }

    // TRANSPORTATION: DRIVER INFO
    if (command === 'driverinfo') {
      if (!await requireRole(interaction, operationsManagement)) return;

      const user = interaction.options.getUser('user');
      const employee = db.prepare(
        'SELECT * FROM employees WHERE user_id = ?'
      ).get(user.id);

      const routes = db.prepare(`
        SELECT * FROM routes
        WHERE driver_id = ?
        ORDER BY id ASC
      `).all(user.id);

      const routeText = routes.length
        ? routes.map(r => `• #${r.id} — ${r.route_name} (Bus ${r.bus_number || 'N/A'})`).join('\n')
        : 'No routes assigned';

      const embed = new EmbedBuilder()
        .setTitle(`Driver Information — ${user.tag}`)
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: 'Position', value: employee?.position || 'Not recorded', inline: true },
          { name: 'Status', value: employee?.status || 'Not recorded', inline: true },
          { name: 'Assigned Routes', value: routeText }
        )
        .setColor(0x17365D);

      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // TRANSPORTATION: DISPATCH
    if (command === 'dispatch') {
      if (!await requireRole(interaction, operationsManagement)) return;

      const message = interaction.options.getString('message');

      await interaction.channel.send({
        content: `📡 **NORTHPOINT DISPATCH UPDATE**\n${message}`,
        allowedMentions: { parse: [] }
      });

      db.prepare(`
        INSERT INTO dispatch_logs (dispatcher_id, message)
        VALUES (?, ?)
      `).run(interaction.user.id, message);

      await logStaffAction(
        interaction.user.id,
        'Sent Dispatch Update',
        message
      );

      return interaction.reply({
        content: 'Dispatch update sent and recorded.',
        ephemeral: true
      });
    }

    // TRANSPORTATION: FLEET
    if (command === 'fleet') {
      if (!await requireRole(interaction, operationsManagement)) return;

      const subcommand = interaction.options.getSubcommand();

      if (subcommand === 'add') {
        const bus = interaction.options.getString('bus');
        const model = interaction.options.getString('model');

        try {
          db.prepare(`
            INSERT INTO fleet (bus_number, bus_model)
            VALUES (?, ?)
          `).run(bus, model);
        } catch {
          return interaction.reply({
            content: 'That bus number already exists in the fleet.',
            ephemeral: true
          });
        }

        await logStaffAction(
          interaction.user.id,
          'Added Fleet Vehicle',
          `Bus ${bus} — ${model}`
        );

        return interaction.reply({
          content: `Bus **${bus}** has been added to the fleet.`,
          ephemeral: true
        });
      }

      if (subcommand === 'list') {
        const buses = db.prepare(
          'SELECT * FROM fleet ORDER BY bus_number ASC LIMIT 40'
        ).all();

        if (!buses.length) {
          return interaction.reply({
            content: 'No buses have been added to the fleet yet.',
            ephemeral: true
          });
        }

        const description = buses.map(bus =>
          `**Bus ${bus.bus_number}** — ${bus.bus_model}\nStatus: ${bus.status}\nDriver: ${bus.assigned_driver ? `<@${bus.assigned_driver}>` : 'Unassigned'}`
        ).join('\n\n');

        return interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setTitle('NorthPoint Fleet Directory')
              .setDescription(shorten(description, 4000))
              .setColor(0x17365D)
          ],
          ephemeral: true
        });
      }

      if (subcommand === 'update') {
        const bus = interaction.options.getString('bus');
        const status = interaction.options.getString('status');

        const result = db.prepare(
          'UPDATE fleet SET status = ? WHERE bus_number = ?'
        ).run(status, bus);

        if (!result.changes) {
          return interaction.reply({
            content: 'That bus number was not found.',
            ephemeral: true
          });
        }

        await logStaffAction(
          interaction.user.id,
          'Updated Bus Status',
          `Bus ${bus} — New status: ${status}`
        );

        return interaction.reply({
          content: `Bus ${bus} status updated to **${status}**.`,
          ephemeral: true
        });
      }
    }

    // COMPANY: ANNOUNCEMENT
    if (command === 'announcement') {
      if (!await requireRole(interaction, fullModeration)) return;

      const channel = interaction.options.getChannel('channel');
      const message = interaction.options.getString('message');

      await channel.send({
        embeds: [
          new EmbedBuilder()
            .setTitle('NorthPoint Company Announcement')
            .setDescription(message)
            .setColor(0x17365D)
            .setFooter({ text: 'NorthPoint Student Transportation' })
            .setTimestamp()
        ],
        allowedMentions: { parse: [] }
      });

      await logStaffAction(
        interaction.user.id,
        'Posted Announcement',
        `Channel: #${channel.name}`
      );

      return interaction.reply({
        content: `Announcement posted in ${channel}.`,
        ephemeral: true
      });
    }

    // UTILITIES: EMBED
    if (command === 'embed') {
      if (!await requireRole(interaction, fullModeration)) return;

      const channel = interaction.options.getChannel('channel');
      const title = interaction.options.getString('title');
      const description = interaction.options.getString('description');

      await channel.send({
        embeds: [
          new EmbedBuilder()
            .setTitle(title)
            .setDescription(description)
            .setColor(0x17365D)
            .setFooter({ text: 'NorthPoint Student Transportation' })
            .setTimestamp()
        ],
        allowedMentions: { parse: [] }
      });

      await logStaffAction(
        interaction.user.id,
        'Sent Embed',
        `Title: ${title} | Channel: #${channel.name}`
      );

      return interaction.reply({
        content: `Embed sent to ${channel}.`,
        ephemeral: true
      });
    }

    // UTILITIES: POLL
    if (command === 'poll') {
      const channel = interaction.options.getChannel('channel');
      const question = interaction.options.getString('question');
      const option1 = interaction.options.getString('option1');
      const option2 = interaction.options.getString('option2');

      const pollMessage = await channel.send({
        embeds: [
          new EmbedBuilder()
            .setTitle(`📊 ${question}`)
            .setDescription(`🇦 ${option1}\n🇧 ${option2}`)
            .setColor(0x17365D)
            .setFooter({ text: 'NorthPoint Community Poll' })
        ],
        allowedMentions: { parse: [] }
      });

      await pollMessage.react('🇦');
      await pollMessage.react('🇧');

      return interaction.reply({
        content: `Poll created in ${channel}.`,
        ephemeral: true
      });
    }

    // UTILITIES: USER INFO
    if (command === 'userinfo') {
      const user = interaction.options.getUser('user');
      const member = await getMember(interaction.guild, user);

      const embed = new EmbedBuilder()
        .setTitle(`User Information — ${user.tag}`)
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: 'User ID', value: user.id },
          { name: 'Account Created', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:F>` },
          { name: 'Joined Server', value: member?.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:F>` : 'Not a current member' }
        )
        .setColor(0x17365D);

      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // UTILITIES: SERVER INFO
    if (command === 'serverinfo') {
      const guild = interaction.guild;
      const owner = await guild.fetchOwner();

      const embed = new EmbedBuilder()
        .setTitle(`${guild.name} — Server Information`)
        .setThumbnail(guild.iconURL())
        .addFields(
          { name: 'Server Owner', value: owner.user.tag, inline: true },
          { name: 'Members', value: `${guild.memberCount}`, inline: true },
          { name: 'Channels', value: `${guild.channels.cache.size}`, inline: true },
          { name: 'Roles', value: `${guild.roles.cache.size}`, inline: true },
          { name: 'Created', value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:D>`, inline: true }
        )
        .setColor(0x17365D);

      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // UTILITIES: HELP
    if (command === 'help') {
      const embed = new EmbedBuilder()
        .setTitle('NorthPoint Bot — Command Guide')
        .setDescription('NorthPoint Student Transportation management and community bot.')
        .addFields(
          {
            name: 'Moderation',
            value: '`/say` `/warn` `/warnings` `/clearwarnings` `/removewarn` `/timeout` `/untimeout` `/kick` `/ban` `/purge`'
          },
          {
            name: 'Staff Management',
            value: '`/promote` `/demote` `/role` `/staffinfo` `/stafflist`'
          },
          {
            name: 'Reports and Logs',
            value: '`/modlogs` `/stafflogs` `/report` `/case`'
          },
          {
            name: 'Transportation',
            value: '`/route` `/driverinfo` `/dispatch` `/fleet`'
          },
          {
            name: 'Company and Utilities',
            value: '`/announcement` `/embed` `/poll` `/userinfo` `/serverinfo` `/help`'
          }
        )
        .setColor(0x17365D)
        .setFooter({ text: 'Some commands are restricted to authorized staff.' });

      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

  } catch (error) {
    console.error(`Error in /${command}:`, error);

    const message = {
      content: 'Something went wrong while running that command. Check the terminal for details.',
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(message).catch(() => {});
    } else {
      await interaction.reply(message).catch(() => {});
    }
  }
});

client.on('error', error => {
  console.error('Discord client error:', error);
});

if (!process.env.DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN is missing. Check your private .env file.');
  process.exit(1);
}
client.on('guildMemberAdd', async (member) => {
  const welcomeChannel = member.guild.channels.cache.get(
    config.welcome.channel
  );

  if (!welcomeChannel) return;

  welcomeChannel.send({
    content: `Welcome to **NorthPoint Student Transportation**, ${member}!

We're glad to have you in our community.

**Moving Students. Connecting Communities.**`
  });
});
client.login(process.env.DISCORD_TOKEN);
