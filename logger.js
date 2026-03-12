const { createLogger, format, transports } = require('winston');
const fs   = require('node:fs');
const path = require('node:path');

const { combine, timestamp, printf, colorize, errors } = format;

const logsDir = path.join(__dirname, 'logs');
if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

const runTimestamp = new Date().toISOString().replace(/[:.]/g, '-');
const runLogFile   = path.join(logsDir, `sinta-${runTimestamp}.log`);

const logFormat = printf(({ level, message, timestamp: ts, stack }) => {
    const base = `${ts} ${level}: ${message}`;
    return stack ? `${base} - ${stack}` : base;
});

const logger = createLogger({
    transports: [
        new transports.Console({
            format: combine(
                errors({ stack: true }),
                colorize(),
                timestamp(),
                logFormat,
            ),
        }),
        new transports.File({
            filename: runLogFile,
            format: combine(
                errors({ stack: true }),
                timestamp(),
                logFormat,
            ),
        }),
    ],
});

module.exports = logger;