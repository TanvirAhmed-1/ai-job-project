document.addEventListener("DOMContentLoaded", () => {
  const apiUrlInput = document.getElementById("apiUrl");
  const adminPassInput = document.getElementById("adminPass");
  const statusDiv = document.getElementById("status");

  // Load saved credentials
  chrome.storage.local.get(["apiUrl", "adminPass"], (result) => {
    if (result.apiUrl) apiUrlInput.value = result.apiUrl;
    if (result.adminPass) adminPassInput.value = result.adminPass;
  });

  // Save credentials on input change
  const saveCredentials = () => {
    chrome.storage.local.set({
      apiUrl: apiUrlInput.value.trim(),
      adminPass: adminPassInput.value.trim(),
    });
  };
  apiUrlInput.addEventListener("input", saveCredentials);
  adminPassInput.addEventListener("input", saveCredentials);

  function setStatus(text, isError = false) {
    statusDiv.textContent = text;
    statusDiv.className = "status-msg " + (isError ? "error" : "success");
  }

  // Helper to send request to dashboard API
  async function sendCookiesToApi(payload, successMsg = "Cookies synced successfully!") {
    const apiUrl = apiUrlInput.value.trim().replace(/\/$/, "");
    const adminPass = adminPassInput.value.trim();

    try {
      setStatus("Syncing with dashboard...");
      const res = await fetch(`${apiUrl}/api/config/sync-cookies`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPass,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || `HTTP error ${res.status}`);
      }

      setStatus(successMsg);
    } catch (err) {
      console.error(err);
      setStatus(`Failed to sync: ${err.message}`, true);
    }
  }

  // LinkedIn Sync
  document.getElementById("syncLinkedin").addEventListener("click", async () => {
    setStatus("Reading LinkedIn session...");
    chrome.cookies.getAll({ url: "https://www.linkedin.com" }, async (cookies) => {
      const hasSession = cookies.some((c) => c.name === "li_at");
      if (!hasSession) {
        setStatus("LinkedIn cookie not found. Please log in to LinkedIn first.", true);
        return;
      }
      const liCookieString = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
      await sendCookiesToApi({ linkedinCookie: liCookieString });
    });
  });

  // Facebook Sync
  document.getElementById("syncFacebook").addEventListener("click", async () => {
    setStatus("Reading Facebook session...");
    chrome.cookies.getAll({ url: "https://www.facebook.com" }, async (cookies) => {
      const hasSession = cookies.some((c) => c.name === "c_user" || c.name === "xs");
      if (!hasSession) {
        setStatus("Facebook session cookies not found. Please log in to Facebook first.", true);
        return;
      }

      const fbCookieString = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
      await sendCookiesToApi({ facebookCookie: fbCookieString });
    });
  });

  // Sync Both
  document.getElementById("syncAll").addEventListener("click", async () => {
    setStatus("Reading session cookies...");
    
    // Get LinkedIn
    chrome.cookies.getAll({ url: "https://www.linkedin.com" }, (liCookies) => {
      const hasLi = liCookies.some((c) => c.name === "li_at");
      const liVal = hasLi ? liCookies.map((c) => `${c.name}=${c.value}`).join("; ") : null;

      // Get Facebook
      chrome.cookies.getAll({ url: "https://www.facebook.com" }, async (fbCookies) => {
        const hasSession = fbCookies.some((c) => c.name === "c_user" || c.name === "xs");
        const fbVal = hasSession ? fbCookies.map((c) => `${c.name}=${c.value}`).join("; ") : null;

        if (!liVal && !fbVal) {
          setStatus("No session cookies found. Please log in to LinkedIn/Facebook first.", true);
          return;
        }

        const payload = {};
        let successMsg = "";
        
        if (liVal && fbVal) {
          payload.linkedinCookie = liVal;
          payload.facebookCookie = fbVal;
          successMsg = "LinkedIn & Facebook synced successfully!";
        } else if (liVal) {
          payload.linkedinCookie = liVal;
          successMsg = "LinkedIn synced! (Facebook not logged in)";
        } else if (fbVal) {
          payload.facebookCookie = fbVal;
          successMsg = "Facebook synced! (LinkedIn not logged in)";
        }

        await sendCookiesToApi(payload, successMsg);
      });
    });
  });
});
