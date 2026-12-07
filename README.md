# 日中辞書

个人用的日中词典，做成手机网页 App（PWA），可以离线使用。

- 日文释义优先显示，中文释义默认折叠，点开才看。
- 搜索支持汉字、假名、罗马字（`taberu`），也能输入活用形（「食べた」「勉強しました」），会自动找原形。
- 在词条里长按选中任意词，底部会出现「查」按钮。
- 可以导入自己的 MDX/MDD 词典（大辞林、新明解、日汉双解等）。文件只保存在手机浏览器的私有存储里，不会上传。
- 有历史记录和生词本。

## 安装到手机
用安卓 Chrome 打开网址 → 右上角菜单 → 「添加到主屏幕」/「安装应用」。

## 内置数据
- 日文释义：日语维基词典 (ja.wiktionary.org)
- 中文释义：中文维基词典 (zh.wiktionary.org)，已转为简体

两者都使用 [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/) 许可；数据取自 wiktextract 的抽取结果。

重新生成数据：
```
pip install opencc-python-reimplemented
python3 tools/build_data.py ja-extract.jsonl.gz zh-extract.jsonl.gz data
```
更新数据后，记得把 `sw.js` 里的 `DATA` 缓存名改个版本号。
