#!/usr/bin/env python3
"""Envoie le serveur (backend/*.gs + data/calendrier.js) dans la Google Sheet privée de Marie.

L'adresse /exec ne change pas d'une fois sur l'autre. Secrets lus dans t3-vault, jamais dans le dépôt :
  google-clasp-marie (autorisation Google), gardes-sau-vapid (notifications), gardes-sau-code-marie (code de la responsable,
  envoyé uniquement sous forme d'empreinte), gardes-sau-cle (clé du lien secret, idem).
outils/google.json (ignoré par git) garde l'identifiant de la feuille et du script.
"""
import hashlib, json, pathlib, re, subprocess, sys, urllib.error, urllib.parse, urllib.request

R = pathlib.Path(__file__).resolve().parent.parent
ETAT = R / "outils" / "google.json"
SITE = "https://marieparizot.github.io/gardes-sau-trs/"
# identifiants publics de clasp, l'outil officiel de Google
CLIENT = ("1072944905499-vm2v2i5dvn0a0d2o4ca36i1vge8cvbn0.apps.googleusercontent.com", "v6V3fKV_zWU7iw1DrpO1rknX")
API = "https://script.googleapis.com/v1/projects"
G = "https://www.googleapis.com/auth/"
MANIFESTE = {"timeZone": "Europe/Paris", "exceptionLogging": "STACKDRIVER", "runtimeVersion": "V8",
             "oauthScopes": [G + "spreadsheets", G + "script.external_request", G + "script.scriptapp", G + "script.send_mail", G + "userinfo.email"],
             "webapp": {"executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS"}}


def vault(nom, champ="password"):
    return subprocess.run(["t3-vault", "get", nom, "--field", champ], capture_output=True, text=True, check=True).stdout.strip()


def appel(methode, url, corps=None):
    req = urllib.request.Request(url, method=methode, data=json.dumps(corps).encode() if corps is not None else None,
                                 headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req))
    except urllib.error.HTTPError as e:
        sys.exit("Erreur Google %s : %s" % (e.code, e.read().decode()[:600]))


d = urllib.parse.urlencode({"client_id": CLIENT[0], "client_secret": CLIENT[1], "refresh_token": vault("google-clasp-marie"), "grant_type": "refresh_token"}).encode()
TOKEN = json.load(urllib.request.urlopen("https://oauth2.googleapis.com/token", d))["access_token"]
code = (R / "backend/Code.gs").read_text("utf-8")
for cle, v in {"VAPID_PUBLIC": vault("gardes-sau-vapid", "user"), "VAPID_PRIVE": vault("gardes-sau-vapid"),
               "CODE_EMPREINTE": hashlib.sha256(vault("gardes-sau-code-marie").encode()).hexdigest(), "CLE_EMPREINTE": hashlib.sha256(vault("gardes-sau-cle").encode()).hexdigest(), "SITE_URL": SITE}.items():
    assert v and code.count("__%s__" % cle) == 1, cle
    code = code.replace("__%s__" % cle, v)

etat = json.loads(ETAT.read_text())
if not etat.get("scriptId"):
    etat["scriptId"] = appel("POST", API, {"title": "Gardes SAU", "parentId": etat["feuille"]})["scriptId"]
    ETAT.write_text(json.dumps(etat, indent=2))
base = API + "/" + etat["scriptId"]
appel("PUT", base + "/content", {"files": [
    {"name": "Calendrier", "type": "SERVER_JS", "source": (R / "data/calendrier.js").read_text("utf-8")},
    {"name": "Push", "type": "SERVER_JS", "source": (R / "backend/Push.gs").read_text("utf-8")},
    {"name": "Code", "type": "SERVER_JS", "source": code},
    {"name": "appsscript", "type": "JSON", "source": json.dumps(MANIFESTE)}]})
v = appel("POST", base + "/versions", {"description": "Mise à jour"})["versionNumber"]
conf = {"versionNumber": v, "manifestFileName": "appsscript", "description": "Gardes SAU"}
if etat.get("deploymentId"):
    dep = appel("PUT", base + "/deployments/" + etat["deploymentId"], {"deploymentConfig": conf})
else:
    dep = appel("POST", base + "/deployments", conf)
    etat["deploymentId"] = dep["deploymentId"]
etat["url"] = next(e["webApp"]["url"] for e in dep["entryPoints"] if e.get("entryPointType") == "WEB_APP")
ETAT.write_text(json.dumps(etat, indent=2))
c = R / "config.js"
c.write_text(re.sub(r'API_URL: "[^"]*"', 'API_URL: "%s"' % etat["url"], c.read_text("utf-8")), "utf-8")
print("Version", v, "en place :", etat["url"])
