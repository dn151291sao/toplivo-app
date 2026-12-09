
importScripts(
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js"
);

importScripts(
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js"
);

firebase.initializeApp({
  apiKey: "AIzaSyB-5ILfvDTNILBzfkIAkhKn4v7m8tzWU_A",
  authDomain: "my-business-app-fad6a.firebaseapp.com",
  projectId: "my-business-app-fad6a",
  storageBucket: "my-business-app-fad6a.firebasestorage.app",
  messagingSenderId: "243391269879",
  appId: "1:243391269879:web:77d59ca61dc974e9f6bcf2"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {

  if (payload.notification) return;

  const title =
    payload.data?.title || "Мой бизнес";

  const options = {
    body: payload.data?.body || "Новое напоминание",
    data: {
      url: self.registration.scope
    }
  };

  return self.registration.showNotification(
    title,
    options
  );

});
