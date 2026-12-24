import {packCloudSnapshot,unpackCloudSnapshot} from '../domain/cloud-snapshot.js';
// Casos de uso separados de Supabase: validación, control de versiones y restauración.
export function createCloudSyncService({repository,getLocalBackup,applyRemoteBackup,saveSafetyBackup}){
  let knownRevision=null;
  return {
    get knownRevision(){return knownRevision;},
    get email(){return repository.email;},
    get authenticated(){return repository.authenticated;},
    async login(email,password){await repository.login(email,password);knownRevision=null;return repository.email;},
    logout(){repository.logout();knownRevision=null;},
    async inspect(){return repository.getSnapshot();},
    async upload(){
      if(knownRevision===null){
        const existing=await repository.getSnapshot();
        if(existing)throw new Error('Ya existe información en la nube. Primero descárgala y revísala antes de subir nuevos cambios.');
        knownRevision=0;
      }
      const payload=packCloudSnapshot(getLocalBackup());
      const result=await repository.saveSnapshot(payload,knownRevision);
      knownRevision=result.revision;
      return result;
    },
    async download(){
      const remote=await repository.getSnapshot();
      if(!remote)throw new Error('Todavía no hay un respaldo en la nube. Usa Subir para crear el primero.');
      const backup=unpackCloudSnapshot(remote.payload);
      // El respaldo local se descarga antes de cambiar un solo registro.
      await saveSafetyBackup();
      await applyRemoteBackup(backup);
      knownRevision=remote.revision;
      return {revision:remote.revision,updatedAt:remote.updatedAt};
    }
  };
}
