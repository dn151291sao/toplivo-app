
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
 "petrolDiscountPrice"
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

  return Boolean(
   clients.length ||
   debts.length ||
   sales.diesel?.length ||
   sales.petrol?.length
  );

 }catch(error){

  return true;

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
      "Первый перенос необходимо выполнить из приложения с историей"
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

 }catch(error){

  onStatus(
   "Синхронизация не запущена",
   "#f87171"
  );

  throw error;

 }

 if(!equal(collectData(),initialData)){

  throw new Error(
   "Локальные данные изменились во время подключения"
  );

 }

 if(
  hasBusinessData(initialData) &&
  !equal(initialData,baseline)
 ){

  const approved = confirm(
   "В облаке уже есть данные.\n\n"+
   "Загрузить облачную версию на это устройство?\n\n"+
   "Резервная копия локальных данных сохранена."
  );

  if(!approved){

   onStatus(
    "Перенос отменён",
    "#facc15"
   );

   throw new Error(
    "Пользователь отменил перенос"
   );

  }

 }

 applyData(baseline);

 onUpdate();

 onStatus(
  "Данные синхронизированы",
  "#4ade80"
 );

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

   onStatus(
    equal(collectData(),baseline)
     ? "Данные синхронизированы"
     : "Ожидание сохранения",
    equal(collectData(),baseline)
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
     "Данные изменены на другом устройстве.\n"+
     "Локальные изменения сохранены.\n"+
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

   applyData(remote);

   baseline = remote;

   onUpdate();

   onStatus(
    "Данные синхронизированы",
    "#4ade80"
   );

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

  window.removeEventListener("online",flush);

  document.removeEventListener(
   "visibilitychange",
   flush
  );

 };

}
