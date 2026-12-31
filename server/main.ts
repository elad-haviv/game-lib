import { app } from './app.ts'
import { backup, db } from './db.ts'
import { purgeReading } from './reading.ts'
import { seedPage } from './pages.ts'

const port = Number(process.env.PORT ?? 3000)
app.listen(port, () => console.log(`game-lib on ${port}`))

const safeBackup = () => { try { backup() } catch (e) { console.error('backup', e) } try { purgeReading() } catch (e) { console.error('reading', e) } }
safeBackup()
seedPage()
setInterval(safeBackup, 3600_000)

const stop = () => { app.close(() => { db.close(); process.exit(0) }); setTimeout(() => process.exit(0), 3000).unref() }
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
