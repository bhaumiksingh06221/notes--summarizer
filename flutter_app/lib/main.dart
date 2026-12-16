import 'dart:async';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

const _surfaceColor = Color(0xFF09090B);
const _appUrl = String.fromEnvironment(
  'COGNISTUDY_WEB_URL',
  defaultValue: 'https://notes-summarizer-3tlm5ffon-it-workshop.vercel.app/dashboard.html',
);

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  unawaited(SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge));
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: _surfaceColor,
      systemNavigationBarColor: _surfaceColor,
      statusBarIconBrightness: Brightness.light,
      systemNavigationBarIconBrightness: Brightness.light,
    ),
  );
  runApp(const CogniStudyApp());
}

class CogniStudyApp extends StatelessWidget {
  const CogniStudyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'CogniStudy AI',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF6366F1),
          brightness: Brightness.dark,
        ),
        scaffoldBackgroundColor: _surfaceColor,
        useMaterial3: true,
      ),
      home: const CogniStudyWebView(),
    );
  }
}

class CogniStudyWebView extends StatefulWidget {
  const CogniStudyWebView({super.key});

  @override
  State<CogniStudyWebView> createState() => _CogniStudyWebViewState();
}

class _CogniStudyWebViewState extends State<CogniStudyWebView> {
  late final WebViewController _controller;
  bool _isLoading = true;
  bool _canGoBack = false;
  bool _hasMainFrameError = false;
  int _progress = 0;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController();
    unawaited(_configureWebView());
  }

  Future<void> _configureWebView() async {
    await _controller.setJavaScriptMode(JavaScriptMode.unrestricted);
    await _controller.setBackgroundColor(_surfaceColor);
    await _controller.setNavigationDelegate(
      NavigationDelegate(
        onProgress: (progress) {
          if (!mounted || progress == _progress) return;
          setState(() => _progress = progress);
        },
        onPageStarted: (_) {
          if (!mounted) return;
          setState(() {
            _isLoading = true;
            _hasMainFrameError = false;
            _progress = 0;
          });
        },
        onPageFinished: (_) => unawaited(_refreshHistory()),
        onWebResourceError: (error) {
          if (error.isForMainFrame == false || !mounted) return;
          setState(() {
            _isLoading = false;
            _hasMainFrameError = true;
          });
        },
        onNavigationRequest: (request) {
          final uri = Uri.tryParse(request.url);
          if (uri == null || !{'http', 'https'}.contains(uri.scheme)) {
            return NavigationDecision.prevent;
          }
          return NavigationDecision.navigate;
        },
      ),
    );

    final userAgent = await _controller.getUserAgent();
    if (userAgent == null || !userAgent.contains('CogniStudyFlutter')) {
      final appUserAgent = userAgent == null || userAgent.isEmpty
          ? 'CogniStudyFlutter/1.0'
          : '$userAgent CogniStudyFlutter/1.0';
      await _controller.setUserAgent(appUserAgent);
    }

    final platformController = _controller.platform;
    if (platformController is AndroidWebViewController) {
      await platformController.setUseWideViewPort(true);
      await platformController.setTextZoom(100);
      await platformController.setHorizontalScrollBarEnabled(false);
      await platformController.setOnShowFileSelector(_selectFiles);
    }

    await _controller.loadRequest(Uri.parse(_appUrl));
  }

  Future<List<String>> _selectFiles(FileSelectorParams params) async {
    final selectedFiles = params.mode == FileSelectorMode.openMultiple
        ? await FilePicker.pickFiles()
        : await FilePicker.pickFile().then(
            (file) => file == null ? <PlatformFile>[] : <PlatformFile>[file],
          );

    return selectedFiles
        .where((file) => file.path != null)
        .map((file) => Uri.file(file.path!).toString())
        .toList(growable: false);
  }

  Future<void> _refreshHistory() async {
    final canGoBack = await _controller.canGoBack();
    if (!mounted) return;
    setState(() {
      _isLoading = false;
      _progress = 100;
      _canGoBack = canGoBack;
    });
  }

  Future<void> _retry() async {
    setState(() {
      _isLoading = true;
      _hasMainFrameError = false;
      _progress = 0;
    });
    await _controller.reload();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope<Object?>(
      canPop: !_canGoBack,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _canGoBack) unawaited(_controller.goBack());
      },
      child: Scaffold(
        resizeToAvoidBottomInset: true,
        body: SafeArea(
          child: Stack(
            children: [
              WebViewWidget(controller: _controller),
              if (_isLoading)
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: LinearProgressIndicator(
                    value: _progress == 0 ? null : _progress / 100,
                    minHeight: 2,
                    backgroundColor: Colors.transparent,
                    color: const Color(0xFF6366F1),
                  ),
                ),
              if (_hasMainFrameError)
                Positioned.fill(
                  child: ColoredBox(
                    color: _surfaceColor,
                    child: Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.wifi_off, size: 40),
                            const SizedBox(height: 16),
                            const Text(
                              'Could not load CogniStudy AI.',
                              textAlign: TextAlign.center,
                            ),
                            const SizedBox(height: 16),
                            FilledButton(
                              onPressed: _retry,
                              child: const Text('Try again'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
