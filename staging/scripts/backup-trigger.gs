// Optional unattended retry for draft/preview deployments (Netlify cron does not run there).
// In Apps Script > Project Settings > Script properties, set STAGING_URL and BACKUP_JOB_TOKEN.
// Run installBackupTrigger once and approve its network/trigger permissions.
function retryGilGuliBackup() {
  var p = PropertiesService.getScriptProperties();
  var url = p.getProperty('STAGING_URL');
  var token = p.getProperty('BACKUP_JOB_TOKEN');
  if (!url || !/^https:\/\/[a-z0-9-]+\.netlify\.app\/?$/.test(url) || !token) {
    throw new Error('Set STAGING_URL to the exact preview HTTPS URL and BACKUP_JOB_TOKEN in Script properties.');
  }
  var response = UrlFetchApp.fetch(url.replace(/\/$/, '') + '/staging/api/backup/job', {
    method: 'post', headers: {Authorization: 'Bearer ' + token},
    contentType: 'application/json', payload: '{}', muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) throw new Error('Backup retry HTTP ' + response.getResponseCode());
  var result = JSON.parse(response.getContentText());
  if (result.status !== 'current' && result.status !== 'synced') throw new Error('Backup remains pending: ' + result.status);
}
function installBackupTrigger() {
  var exists = ScriptApp.getProjectTriggers().some(function(t) { return t.getHandlerFunction() === 'retryGilGuliBackup'; });
  if (!exists) ScriptApp.newTrigger('retryGilGuliBackup').timeBased().everyMinutes(5).create();
}
