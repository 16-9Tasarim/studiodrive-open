Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
root = fs.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = root
sh.Environment("Process")("STUDIO_NO_BROWSER") = "1"
sh.Run """C:\Python314\pythonw.exe"" """ & root & "\server.py""", 0, False

