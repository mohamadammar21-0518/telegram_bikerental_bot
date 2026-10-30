FROM python:3.12-slim
WORKDIR /app
COPY service.py /app/service.py
RUN mkdir /data && chown 1000:1000 /data
USER 1000:1000
EXPOSE 8090
CMD ["python", "service.py"]
