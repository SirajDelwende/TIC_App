import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  collection,
  getDocs,
  updateDoc,
  increment,
  addDoc,
  deleteDoc, // INFUSED: Needed for deleting investments
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBE4WdiXAk27m_jwCbFAAKJ43E0o9QPIJM",
  authDomain: "afif-app-efb2e.firebaseapp.com",
  projectId: "afif-app-efb2e",
  storageBucket: "afif-app-efb2e.firebasestorage.app",
  messagingSenderId: "777439940752",
  appId: "1:777439940752:web:34f3fc4f6561bea60b0815",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- GLOBAL STATE ---
let globalTotalContributed = 0;
let globalNetWorth = 0;
let currentUserData = null;
let isAdminInMemberMode = false;

// --- NAVIGATION ENGINE ---
function showPanel(panelId, title = "Dashboard") {
  document
    .querySelectorAll(".view-panel")
    .forEach((p) => p.classList.add("hidden"));
  const target = document.getElementById(panelId);
  if (target) {
    target.classList.remove("hidden");
    const titleEl = document.getElementById("page-title");
    if (titleEl) titleEl.textContent = title;
  }
}

// --- 1. AUTH OBSERVER ---
onAuthStateChanged(auth, async (user) => {
  if (user) {
    const userDoc = await getDoc(doc(db, "users", user.uid));
    if (userDoc.exists()) {
      currentUserData = { id: user.uid, ...userDoc.data() };
      const investments = await fetchGlobalStats();
      initDashboard(currentUserData, investments);
      renderMemberHistory(user.uid);
    }
  } else {
    document.getElementById("auth-overlay")?.classList.remove("hidden");
    document.getElementById("app-shell")?.classList.add("hidden");
  }
});

// --- 2. LOGIN / SIGNUP LOGIC ---
document.getElementById("btn-login")?.addEventListener("click", async () => {
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value.trim();
  if (!email || !password) return alert("Please enter all fields");
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (e) {
    alert("Login Error: " + e.message);
  }
});

document.getElementById("btn-signup")?.addEventListener("click", async () => {
  const name = document.getElementById("signup-name").value.trim();
  const email = document.getElementById("signup-email").value.trim();
  const password = document.getElementById("signup-password").value.trim();
  if (!name || !email || !password) return alert("All fields required");
  try {
    const res = await createUserWithEmailAndPassword(auth, email, password);
    await setDoc(doc(db, "users", res.user.uid), {
      name,
      email,
      role: "member",
      total_contributed: 0,
      createdAt: new Date(),
    });
    alert("Account Created!");
    location.reload();
  } catch (e) {
    alert("Signup Error: " + e.message);
  }
});

// --- 3. DATA FETCHING & GLOBAL STATS ---
async function fetchGlobalStats() {
  let totalContrib = 0,
    totalProfits = 0,
    activePrincipal = 0;

  const uSnap = await getDocs(collection(db, "users"));
  uSnap.forEach((d) => (totalContrib += d.data().total_contributed || 0));

  const invList = [];
  try {
    const invSnap = await getDocs(collection(db, "investments"));
    invSnap.forEach((d) => {
      const inv = { id: d.id, ...d.data() }; // INFUSED: Capturing Document ID
      invList.push(inv);
      totalProfits += inv.returns || 0;
      if (inv.status === "Active") activePrincipal += inv.amount || 0;
    });
  } catch (e) {
    console.warn("Investments empty.");
  }

  globalTotalContributed = totalContrib;
  const availableFunds = totalContrib + totalProfits;
  globalNetWorth = availableFunds + activePrincipal;

  const updateText = (ids, val) =>
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerText = `GHS ${val.toFixed(2)}`;
    });

  updateText(
    ["admin-available-funds", "member-available-funds"],
    availableFunds
  );
  updateText(["admin-active-value", "member-active-value"], activePrincipal);
  updateText(["admin-grand-total", "member-grand-total"], globalNetWorth);

  return invList;
}

// --- 4. DASHBOARD INITIALIZATION ---
async function initDashboard(userData, investments) {
  document.getElementById("auth-overlay")?.classList.add("hidden");
  document.getElementById("app-shell")?.classList.remove("hidden");
  document.getElementById("user-display-name").textContent = userData.name;

  document
    .querySelectorAll(".admin-only, .super-admin-only")
    .forEach((el) => el.classList.add("hidden"));

  if (userData.role === "super-admin" || userData.role === "admin") {
    document
      .querySelectorAll(".admin-only")
      .forEach((el) => el.classList.remove("hidden"));
    if (userData.role === "super-admin") {
      document
        .querySelectorAll(".super-admin-only")
        .forEach((el) => el.classList.remove("hidden"));
    }
    showPanel("admin-section", "Admin Dashboard");
    renderAdminUI();
  } else {
    showPanel("member-dashboard", "Member Dashboard");
    renderMemberUI(userData);
  }
  renderInvestmentTables(investments);
}

// --- 5. MEMBER UI ---
function renderMemberUI(userData) {
  const myCont = userData.total_contributed || 0;
  const ratio =
    globalTotalContributed > 0 ? myCont / globalTotalContributed : 0;

  const balanceEl = document.getElementById("total-balance");
  const sharePercEl = document.getElementById("share-percentage");
  const shareValEl = document.getElementById("share-value");

  if (balanceEl) balanceEl.innerText = `GHS ${myCont.toFixed(2)}`;
  if (sharePercEl)
    sharePercEl.innerText = `${((ratio || 0) * 100).toFixed(2)}% of Fund`;
  if (shareValEl)
    shareValEl.innerText = `GHS ${(ratio * globalNetWorth).toFixed(2)}`;
}

// --- 6. UNIFIED INVESTMENT TABLE (INFUSED WITH EDIT/DELETE) ---
function renderInvestmentTables(investments) {
  const memberTable = document.getElementById("member-investment-body");
  const adminTable = document.getElementById("admin-investment-body");

  // Member Rows (View Only)
  const mRows = investments
    .map(
      (inv) => `
    <tr>
      <td>${inv.name}</td>
      <td>GHS ${inv.amount.toFixed(2)}</td>
      <td style="color: ${
        inv.returns >= 0 ? "green" : "red"
      }">GHS ${inv.returns.toFixed(2)}</td>
      <td><span class="badge" style="background: ${
        inv.status === "Active" ? "#2e7d32" : "#666"
      }">${inv.status}</span></td>
    </tr>`
    )
    .join("");

  // Admin Rows (With Actions)
  const aRows = investments
    .map(
      (inv) => `
    <tr>
      <td>${inv.name}</td>
      <td>GHS ${inv.amount.toFixed(2)}</td>
      <td>GHS ${inv.returns.toFixed(2)}</td>
      <td><span class="badge" style="background: ${
        inv.status === "Active" ? "#2e7d32" : "#666"
      }">${inv.status}</span></td>
      <td>
        <button onclick="editInvestment('${
          inv.id
        }')" class="btn-primary-small" style="background:#ffa000"><i class="fas fa-edit"></i></button>
        <button onclick="deleteInvestment('${
          inv.id
        }')" class="btn-primary-small" style="background:#d32f2f"><i class="fas fa-trash"></i></button>
      </td>
    </tr>`
    )
    .join("");

  if (memberTable) memberTable.innerHTML = mRows;
  if (adminTable) adminTable.innerHTML = aRows;
}

// --- 7. INFUSED: EDIT & DELETE LOGIC ---
window.editInvestment = async (id) => {
  try {
    const d = await getDoc(doc(db, "investments", id));
    if (!d.exists()) return;
    const data = d.data();

    document.getElementById("inv-name").value = data.name;
    document.getElementById("inv-amount").value = data.amount;
    document.getElementById("inv-returns").value = data.returns;
    document.getElementById("inv-status").value = data.status;

    const saveBtn = document.getElementById("btn-save-inv");
    saveBtn.textContent = "Update Investment";
    saveBtn.dataset.mode = "edit";
    saveBtn.dataset.editId = id;

    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (e) {
    alert("Edit Error: " + e.message);
  }
};

window.deleteInvestment = async (id) => {
  if (!confirm("Are you sure you want to delete this investment?")) return;
  try {
    await deleteDoc(doc(db, "investments", id));
    alert("Investment Deleted");
    location.reload();
  } catch (e) {
    alert("Delete Error: " + e.message);
  }
};

// --- 8. ADMIN & DIRECTORY UI ---
async function renderAdminUI() {
  const memberSelect = document.getElementById("member-select");
  const tableBody = document.getElementById("member-table-body");
  if (memberSelect)
    memberSelect.innerHTML = '<option value="">Select Member</option>';
  if (tableBody) tableBody.innerHTML = "";

  const uSnap = await getDocs(collection(db, "users"));
  uSnap.forEach((docSnap) => {
    const data = docSnap.data();
    const ratio =
      globalTotalContributed > 0
        ? (data.total_contributed || 0) / globalTotalContributed
        : 0;
    if (memberSelect) {
      let opt = document.createElement("option");
      opt.value = docSnap.id;
      opt.textContent = data.name;
      memberSelect.appendChild(opt);
    }
    if (tableBody) {
      tableBody.innerHTML += `
        <tr>
          <td><strong>${data.name}</strong></td>
          <td>GHS ${(data.total_contributed || 0).toFixed(2)}</td>
          <td>${(ratio * 100).toFixed(2)}%</td>
          <td>GHS ${(ratio * globalNetWorth).toFixed(2)}</td>
        </tr>`;
    }
  });
}

// --- 9. RECORD CONTRIBUTION & SAVE/UPDATE INVESTMENT ---
document
  .getElementById("btn-record-cont")
  ?.addEventListener("click", async () => {
    const id = document.getElementById("member-select").value;
    const amt = parseFloat(document.getElementById("cont-amount").value);
    if (!id || isNaN(amt)) return alert("Invalid entry");
    try {
      await updateDoc(doc(doc(db, "users", id)), {
        total_contributed: increment(amt),
      });
      await addDoc(collection(db, "transactions"), {
        userId: id,
        amount: amt,
        type: "Manual Contribution",
        date: new Date(),
      });
      alert("Contribution saved!");
      location.reload();
    } catch (e) {
      alert(e.message);
    }
  });

document.getElementById("btn-save-inv")?.addEventListener("click", async () => {
  const btn = document.getElementById("btn-save-inv");
  const name = document.getElementById("inv-name").value.trim();
  const amount = parseFloat(document.getElementById("inv-amount").value);
  const returns = parseFloat(document.getElementById("inv-returns").value) || 0;
  const status = document.getElementById("inv-status").value;

  if (!name || isNaN(amount)) return alert("Please enter Name and Principal");

  try {
    if (btn.dataset.mode === "edit") {
      await updateDoc(doc(db, "investments", btn.dataset.editId), {
        name,
        amount,
        returns,
        status,
      });
      alert("Investment Updated!");
    } else {
      await addDoc(collection(db, "investments"), {
        name,
        amount,
        returns,
        status,
        createdAt: new Date(),
      });
      alert("Investment Recorded!");
    }
    location.reload();
  } catch (e) {
    alert("Save Error: " + e.message);
  }
});

// --- 10. NAVIGATION CLICKS ---
document.getElementById("btn-view-directory")?.addEventListener("click", () => {
  showPanel("directory-section", "Member Directory");
  renderAdminUI();
});

document.getElementById("btn-view-dashboard")?.addEventListener("click", () => {
  if (
    currentUserData.role === "admin" ||
    currentUserData.role === "super-admin"
  ) {
    showPanel("admin-section", "Admin Dashboard");
  } else {
    showPanel("member-dashboard", "Member Dashboard");
  }
});

// --- 11. REPORT GENERATOR ---
document
  .getElementById("btn-generate-report")
  ?.addEventListener("click", async () => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    try {
      const [transSnap, invSnap] = await Promise.all([
        getDocs(collection(db, "transactions")),
        getDocs(collection(db, "investments")),
      ]);
      let monthlyContrib = 0,
        monthlyProfits = 0;
      transSnap.forEach((d) => {
        const data = d.data();
        const txDate = data.date?.toDate
          ? data.date.toDate()
          : new Date(data.date);
        if (txDate >= thirtyDaysAgo) monthlyContrib += Number(data.amount) || 0;
      });
      invSnap.forEach((d) => {
        const data = d.data();
        const invDate = (data.createdAt || data.date)?.toDate
          ? (data.createdAt || data.date).toDate()
          : new Date();
        if (invDate >= thirtyDaysAgo)
          monthlyProfits += Number(data.returns) || 0;
      });

      document.getElementById("report-display")?.classList.remove("hidden");
      document.getElementById(
        "report-new-contrib"
      ).innerText = `GHS ${monthlyContrib.toFixed(2)}`;
      document.getElementById(
        "report-new-profits"
      ).innerText = `GHS ${monthlyProfits.toFixed(2)}`;
      document.getElementById("report-total-growth").innerText = `GHS ${(
        monthlyContrib + monthlyProfits
      ).toFixed(2)}`;
      alert("30-Day Report Ready!");
    } catch (err) {
      alert("Report Error");
    }
  });

// --- 12. PDF STATEMENT ---
async function renderMemberHistory(userId) {
  const tableBody = document.getElementById("member-txn-body");
  if (!tableBody) return;
  tableBody.innerHTML = "";
  const qSnap = await getDocs(collection(db, "transactions"));
  qSnap.forEach((d) => {
    const data = d.data();
    if (data.userId === userId) {
      const dateVal = data.date?.toDate
        ? data.date.toDate().toLocaleDateString()
        : new Date(data.date).toLocaleDateString();
      tableBody.innerHTML += `<tr><td>${dateVal}</td><td>${data.type}</td><td>${
        data.reference || "-"
      }</td><td>GHS ${data.amount.toFixed(2)}</td></tr>`;
    }
  });
}

document
  .getElementById("btn-download-statement")
  ?.addEventListener("click", () => {
    const { jsPDF } = window.jspdf;
    const pdfDoc = new jsPDF();
    pdfDoc.text("AFIF Account Statement", 14, 20);
    pdfDoc.autoTable({ html: "#member-txn-body-table", startY: 30 }); // Ensure your table has this ID or use data
    pdfDoc.save(`Statement_${currentUserData.name}.pdf`);
  });

// --- UTILITIES ---
window.logout = () => signOut(auth).then(() => location.reload());
window.toggleForms = () => {
  document.getElementById("login-section").classList.toggle("hidden");
  document.getElementById("signup-section").classList.toggle("hidden");
};
