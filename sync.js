
import {
 auth,
 db,
 doc,
 onSnapshot,
 serverTimestamp
} from "./firebase.js";

import {
 runTransaction
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const DATA_KEYS = [
 "businessClients",
 "fuelSalesByType",
 "fuelDebts",
 "dieselStationPrice",
 "dieselSellPrice",
 "petrolStationPrice",
 "petrolSellPrice",
 "businessClientPricesV2",
 "businessLastClientsV2",
 "dieselDiscountPrice",
 "petrolDiscountPrice",
 "businessPartsV1",
 "businessExpensesV1",
 "businessPartClientsV1",
 "businessNotesV1"
];

const BACKUP_KEY = "businessBackupBeforeCloudV1";

const OWNER_UID = "bav6YTOs2TdSixaj0Z7qwxbzVul1";

function collectData(){

 const data = {};

 for(const key of DATA_KEYS){

  const value = localStorage.getItem(key);

  if(value !== null){
   data[key] = value;
  }

 }

 return data;

}

function createBackup(){

 if(localStorage.getItem(BACKUP_KEY) === null){

  localStorage.setItem(
   BACKUP_KEY,
   JSON.stringify({
    date: new Date().toISOString(),
    data: collectData()
   })
  );

 }

}

function applyData(data){

 for(const key of DATA_KEYS){

  if(typeof data[key] === "string"){

   localStorage.setItem(key,data[key]);

  }else{

   localStorage.removeItem(key);

  }

 }

}

function equal(a,b){

 if(!a || !b)return false;

 return DATA_KEYS.every(
  key => a[key] === b[key]
 );

}

function hasBusinessData(data){

 try{

  const clients = JSON.parse(
   data.businessClients || "[]"
  );

  const debts = JSON.parse(
   data.fuelDebts || "[]"
  );

  const sales = JSON.parse(
   data.fuelSalesByType || "{}"
  );

  const parts = JSON.parse(
   data.businessPartsV1 || "[]"
  );

  const expenses = JSON.parse(
   data.businessExpensesV1 || "[]"
  );

  const partClients = JSON.parse(
   data.businessPartClientsV1 || "[]"
  );

  const notes = JSON.parse(
   data.businessNotesV1 || "[]"
  );

  return Boolean(
   clients.length ||
   debts.length ||
   sales.diesel?.length ||
   sales.petrol?.length ||
   parts.length ||
   expenses.length ||
   partClients.length ||
   notes.length
  );

 }catch(error){

  return true;

 }

}

function debtTotal(data){

 try{

  const debts = JSON.parse(
   data.fuelDebts || "[]"
  );

  return debts
   .filter(d => !d.paid)
   .reduce(
    (total,d) => total + (Number(d.amount)||0),
    0
   );

 }catch(error){

  return 0;

 }

}

export async function startSync({
 onUpdate = () => {},
 onStatus = () => {}
} = {}){

 const user = auth.currentUser;

 if(!user || user.uid !== OWNER_UID){

  throw new Error("Доступ запрещён");

 }

 const reference = doc(
  db,
  "users",
  user.uid,
  "business",
  "main"
 );

 let baseline = null;
 let busy = false;
 let stopped = false;
 let conflict = false;

 onStatus("Проверка облака","#facc15");

 createBackup();

 const initialData = collectData();

 try{

  baseline = await runTransaction(
   db,
   async transaction => {

    const snapshot = await transaction.get(
     reference
    );

    if(snapshot.exists()){

     const remote = snapshot.data().data;

     if(!remote || typeof remote !== "object"){

      throw new Error(
       "Некорректные данные в облаке"
      );

     }

     return remote;

    }

    if(!hasBusinessData(initialData)){

     throw new Error(
      "Первый перенос необходимо выполнить из основного приложения"
     );

    }

    transaction.set(reference,{

     data: initialData,

     version: 1,

     updatedAt: serverTimestamp()

    });

    return initialData;

   }
  );

  if(!equal(collectData(),initialData)){

   throw new Error(
    "Локальные данные изменились во время подключения"
   );

  }

  if(
   hasBusinessData(initialData) &&
   !equal(initialData,baseline)
  ){

   const localDebt = debtTotal(initialData);

   const cloudDebt = debtTotal(baseline);

   const uploadLocal = confirm(

    "Обнаружены разные версии данных.\n\n"+

    "Долги на телефоне: "+
    localDebt.toFixed(2)+" грн\n"+

    "Долги в облаке: "+
    cloudDebt.toFixed(2)+" грн\n\n"+

    "Использовать данные телефона как основные?\n\n"+

    "OK — загрузить данные телефона в облако.\n"+

    "Отмена — выбрать другой вариант."

   );

   if(uploadLocal){

    const previousCloud = baseline;

    const backupId =
     "backup-"+Date.now()+"-"+
     Math.random().toString(36).slice(2);

    localStorage.setItem(
     "businessCloudBackupV2",
     JSON.stringify(previousCloud)
    );

    localStorage.setItem(
     "businessLocalBackupV2",
     JSON.stringify(initialData)
    );

    await runTransaction(
     db,
     async transaction => {

      const snapshot =
       await transaction.get(reference);

      if(
       !snapshot.exists() ||
       !equal(
        snapshot.data().data,
        previousCloud
       ) ||
       !equal(
        collectData(),
        initialData
       ) ||
       auth.currentUser?.uid !== OWNER_UID
      ){

       throw new Error(
        "Данные изменились. Повторите подключение."
       );

      }

      const backupRef = doc(
       db,
       "users",
       user.uid,
       "business",
       backupId
      );

      transaction.set(backupRef,{

       data: previousCloud,

       source: "cloud-before-transfer",

       updatedAt: serverTimestamp()

      });

      transaction.set(reference,{

       data: initialData,

       version: 1,

       updatedAt: serverTimestamp()

      });

     }
    );

    baseline = initialData;

   }else{

    const downloadCloud = confirm(

     "Загрузить данные из облака?\n\n"+

     "Долги в облаке: "+
     cloudDebt.toFixed(2)+" грн\n\n"+

     "Локальная версия будет сохранена в резервной копии.\n\n"+

     "OK — загрузить облачную версию.\n"+

     "Отмена — оставить всё без изменений."

    );

    if(!downloadCloud){

     throw new Error(
      "Пользователь отменил перенос"
     );

    }

    localStorage.setItem(
     "businessLocalBackupV2",
     JSON.stringify(initialData)
    );

   }

  }

  if(
   auth.currentUser?.uid !== OWNER_UID ||
   !equal(collectData(),initialData)
  ){

   throw new Error(
    "Данные изменились во время переноса"
   );

  }

  applyData(baseline);

  onUpdate();

  onStatus(
   "Данные синхронизированы",
   "#4ade80"
  );

 }catch(error){

  console.error(error);

  onStatus(
   "Только локальные данные",
   "#facc15"
  );

  throw error;

 }

 async function flush(){

  if(
   stopped ||
   busy ||
   conflict ||
   auth.currentUser?.uid !== OWNER_UID
  ){
   return;
  }

  const local = collectData();

  if(equal(local,baseline)){
   return;
  }

  busy = true;

  onStatus(
   "Сохранение в облако...",
   "#facc15"
  );

  try{

   await runTransaction(
    db,
    async transaction => {

     const snapshot =
      await transaction.get(reference);

     const remote =
      snapshot.exists()
       ? snapshot.data().data
       : null;

     if(!remote || !equal(remote,baseline)){

      throw new Error("SYNC_CONFLICT");

     }

     transaction.set(reference,{

      data: local,

      version: 1,

      updatedAt: serverTimestamp()

     });

    }
   );

   baseline = local;

   const saved = equal(
    collectData(),
    baseline
   );

   onStatus(
    saved
     ? "Данные синхронизированы"
     : "Ожидание сохранения",

    saved
     ? "#4ade80"
     : "#facc15"
   );

  }catch(error){

   console.error(error);

   if(error.message === "SYNC_CONFLICT"){

    conflict = true;

    localStorage.setItem(
     "businessSyncConflictBackup",
     JSON.stringify(collectData())
    );

    onStatus(
     "Конфликт данных",
     "#f87171"
    );

    alert(
     "Данные изменены на другом устройстве.\n\n"+
     "Локальные изменения сохранены.\n\n"+
     "Автоматическая запись остановлена."
    );

   }else{

    onStatus(
     "Нет синхронизации",
     "#facc15"
    );

   }

  }finally{

   busy = false;

  }

 }

 const unsubscribe = onSnapshot(

  reference,

  {includeMetadataChanges:true},

  snapshot => {

   if(
    stopped ||
    busy ||
    conflict ||
    auth.currentUser?.uid !== OWNER_UID ||
    snapshot.metadata.fromCache ||
    snapshot.metadata.hasPendingWrites
   ){
    return;
   }

   if(!snapshot.exists()){

    conflict = true;

    onStatus(
     "Облачная база отсутствует",
     "#f87171"
    );

    return;

   }

   const remote = snapshot.data().data;

   if(!remote || typeof remote !== "object"){
    return;
   }

   if(equal(remote,baseline)){
    return;
   }

   if(!equal(collectData(),baseline)){

    conflict = true;

    localStorage.setItem(
     "businessSyncConflictBackup",
     JSON.stringify(collectData())
    );

    onStatus(
     "Конфликт данных",
     "#f87171"
    );

    return;

   }

   try{

    localStorage.setItem(
     "businessBeforeRemoteUpdate",
     JSON.stringify(collectData())
    );

    applyData(remote);

    baseline = remote;

    onUpdate();

    onStatus(
     "Данные синхронизированы",
     "#4ade80"
    );

   }catch(error){

    console.error(error);

    conflict = true;

    onStatus(
     "Ошибка обновления данных",
     "#f87171"
    );

   }

  },

  error => {

   console.error(error);

   onStatus(
    "Ошибка синхронизации",
    "#f87171"
   );

  }

 );

 const timer = setInterval(flush,1500);

 window.addEventListener("online",flush);

 document.addEventListener(
  "visibilitychange",
  flush
 );

 return function stopSync(){

  stopped = true;

  clearInterval(timer);

  unsubscribe();

  window.removeEventListener(
   "online",
   flush
  );

  document.removeEventListener(
   "visibilitychange",
   flush
  );

 };

}
